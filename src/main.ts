/*
 * Created with @iobroker/create-adapter v2.5.0
 */

// The adapter-core module gives you access to the core ioBroker functions
// you need to create an adapter
import * as utils from '@iobroker/adapter-core';
import 'source-map-support/register';
import { IDLE, readMemory, sensorAgrees, shutterStep, type ShutterMemory, type ShutterRules } from './lib/control';
import { buildOwnScene } from './lib/own-plan';
import { PlanError, readBuilding } from './lib/plan-read';
import { trackedMirrors } from './lib/mirrors';
import { withObstacles } from './lib/obstacles';
import { buildScene, type Scene, type SceneMirror } from './lib/scene';
import { sensorSays, sensorSun, sunShines, type SensorWord } from './lib/sensor-light';
import { readSettings, rhythm, safeId, type SensorRule, type Settings } from './lib/settings';
import { lightVector, sunIsHighEnough, sunIsUp, sunPosition } from './lib/sun';
import { stateUsages, windowNames, type UsagesRequest } from './lib/usages';
import { zoneLight, zonePoints, zoneWindows, type ZonePoint } from './lib/zones';

/** Name of the project file of home3d inside the folder of a project. */
const HOME3D_FILE = 'data.json';
/** Read the plan again after this time if it could not be read (ms). */
const PLAN_RETRY = 5 * 60_000;
/** A blind this close to a position counts as being there. */
const TOLERANCE = 2;
/** A blind needs at most this long to get where it was sent (ms). */
const SETTLE = 3 * 60_000;

type Shutter = {
    /** what it is remembered under: the state its position is written to, or "virtual:<window>" without one */
    id: string;
    /** state the position is written to; empty = nothing is moved, the adapter only shows what it would do */
    setId: string;
    /** state the position is read from; empty = not known */
    actualId: string;
    /** keys of the windows it hangs in front of */
    windows: string[];
    shade: number;
};

/** What the sun did when it was followed last. */
type SunLook = {
    /** it stands high enough to shade */
    up: boolean;
    /** keys of the windows it reaches a zone through */
    needed: Set<string>;
    /** per window: the largest share of a zone that lies in the sun through it */
    shares: Map<string, number>;
};

/**
 * A light sensor that tells whether the sun shines: one that says so is enough, all other sensors must agree.
 *
 * @param sensor the sensor
 */
const isLight = (sensor: SensorRule): boolean => !!sensor.place || !!sensor.covered;

/**
 * Whether a sensor decides for some windows: it does for all of them, or for those it is set for.
 *
 * @param sensor the sensor
 * @param windows keys of the windows; empty = the whole house
 */
const decidesFor = (sensor: SensorRule, windows: readonly string[]): boolean =>
    !sensor.windows.length || !windows.length || windows.some(key => sensor.windows.includes(key));

class SunShading extends utils.Adapter {
    private settings: Settings = readSettings({});
    private scene: Scene | undefined;
    private points = new Map<string, ZonePoint[]>();
    private shutters: Shutter[] = [];
    private memory: Record<string, ShutterMemory> = {};
    private memoryStored = '';
    /** what the sensors said last, as it is stored for the settings */
    private agreesStored = '';
    private place: { latitude: number; longitude: number } | undefined;
    private enabled = true;
    /** per sensor (its place in the settings): whether it agrees to shading */
    private agrees = new Map<number, boolean>();
    /** per light sensor (its place in the settings): when it said last that the sun shines, and that it does not */
    private words = new Map<number, SensorWord>();
    private mirrors: SceneMirror[] = [];
    private values = new Map<string, number>();
    /** undefined = the sun is followed anew with the next look */
    private sunLook: SunLook | undefined;
    private timer: ioBroker.Interval | undefined;
    private retry: ioBroker.Timeout | undefined;
    private watched: { instance: string; file: string } | undefined;
    private busy = false;
    private unloaded = false;

    public constructor(options: Partial<utils.AdapterOptions> = {}) {
        super({
            ...options,
            name: 'sun-shading',
        });
        this.on('ready', this.onReady.bind(this));
        this.on('stateChange', this.onStateChange.bind(this));
        this.on('fileChange', this.onFileChange.bind(this));
        this.on('message', this.onMessage.bind(this));
        this.on('unload', this.onUnload.bind(this));
    }

    /**
     * Is called when databases are connected and adapter received configuration.
     */
    private async onReady(): Promise<void> {
        await this.setState('info.connection', false, true);
        this.settings = readSettings(this.config);

        const system = await this.getForeignObjectAsync('system.config');
        const place = [system?.common?.latitude, system?.common?.longitude].map(v =>
            v === undefined || v === null || (v as unknown) === '' ? NaN : Number(v),
        );
        if (place.every(v => Number.isFinite(v))) {
            this.place = { latitude: place[0], longitude: place[1] };
        } else {
            this.log.error('The position of the house is missing: set latitude and longitude in the system settings.');
        }

        await this.createObjects();
        this.enabled = (await this.getStateAsync('enabled'))?.val !== false;
        try {
            const stored = JSON.parse(String((await this.getStateAsync('info.shutters'))?.val || '{}'));
            for (const [id, m] of Object.entries(stored ?? {})) {
                this.memory[id] = readMemory(m);
            }
        } catch {
            // nothing remembered
        }

        const read = new Set<string>();
        for (const w of Object.values(this.settings.windows)) {
            if (w.setId && w.enabled) {
                read.add(w.actualId || w.setId);
            }
        }
        for (const sensor of this.settings.sensors) {
            if (sensor.enabled) {
                read.add(sensor.id);
            }
        }
        for (const id of read) {
            const state = await this.getForeignStateAsync(id).catch(() => undefined);
            this.takeState(id, state);
            await this.subscribeForeignStatesAsync(id);
        }
        await this.subscribeStatesAsync('enabled');

        const { kind, instance, project } = this.settings.source;
        if (kind === 'home3d') {
            if (!instance || !project) {
                this.log.warn('No plan of home3d is chosen yet: open the settings of this instance and choose one.');
                return;
            }
            this.watched = { instance, file: `${project}/${HOME3D_FILE}` };
            await this.subscribeForeignFiles(instance, this.watched.file).catch(e =>
                this.log.debug(`Watching the plan of home3d failed: ${e}`),
            );
        } else if (!this.settings.ownPlan.walls.length && !this.settings.ownPlan.slabs.length) {
            this.log.warn('The plan is empty yet: open the settings of this instance and draw the walls.');
        }
        await this.loadPlan();
        // counted from here on, not by the clock: the full minute, when so much else runs, usually stays free
        const { step, sunEvery } = rhythm(this.settings.interval);
        let steps = 0;
        this.timer = this.setInterval(() => {
            if (++steps % sunEvery === 0) {
                this.sunLook = undefined;
            }
            void this.look();
        }, step * 1000);
        await this.look();
    }

    /** The states of the zones and windows as they are configured; those of removed ones are deleted. */
    private async createObjects(): Promise<void> {
        const wanted = new Set<string>();
        const add = async (id: string, obj: ioBroker.SettableObject): Promise<void> => {
            wanted.add(`${this.namespace}.${id}`);
            await this.extendObject(id, obj);
        };
        const state = (
            name: string,
            type: 'boolean' | 'number' | 'string',
            role: string,
            extra: Partial<ioBroker.StateCommon> = {},
        ): ioBroker.SettableObject => ({
            type: 'state',
            common: { name, type, role, read: true, write: false, ...extra },
            native: {},
        });
        await add(
            'enabled',
            state('Sun protection switched on', 'boolean', 'switch.enable', { write: true, def: true }),
        );
        await add('info.shutters', state('What the adapter remembers of the blinds', 'string', 'json'));
        await add('info.sensors', state('What the sensors say, for the settings', 'string', 'json'));
        await add('info.timezone', state('Time zone of the server, for the settings', 'string', 'text'));
        await this.setStateChangedAsync(
            'info.timezone',
            new Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
            true,
        );
        await add('sun', { type: 'channel', common: { name: 'Sun' }, native: {} });
        await add('sun.azimuth', state('Direction of the sun', 'number', 'value.sun.azimuth', { unit: '°' }));
        await add('sun.elevation', state('Height of the sun', 'number', 'value.sun.elevation', { unit: '°' }));
        await add('zones', { type: 'folder', common: { name: 'Zones' }, native: {} });
        for (const zone of this.settings.zones) {
            const id = `zones.${zone.id}`;
            await add(id, { type: 'channel', common: { name: zone.name }, native: {} });
            await add(`${id}.sunlit`, state('The sun lies on it through a window', 'boolean', 'indicator'));
            await add(`${id}.share`, state('Share of its sunward faces in the sun', 'number', 'value', { unit: '%' }));
            await add(`${id}.windows`, state('Windows the sun comes through', 'string', 'json'));
        }
        await add('windows', { type: 'folder', common: { name: 'Windows' }, native: {} });
        await this.removeObjects('zones', wanted);
    }

    /**
     * Deletes the states of zones or windows that are gone. A state the user has set something up for (history …)
     * stays, that would be lost for good, and says from now on that nothing is shaded.
     *
     * @param folder "zones" or "windows"
     * @param wanted ids of the objects that are still in use
     */
    private async removeObjects(folder: string, wanted: Set<string>): Promise<void> {
        const gone = Object.entries(await this.getAdapterObjectsAsync()).filter(
            ([id]) => id.startsWith(`${this.namespace}.${folder}.`) && !wanted.has(id),
        );
        const kept = gone
            .filter(([, obj]) => obj.type === 'state' && Object.values(obj.common.custom ?? {}).some(Boolean))
            .map(([id]) => id);
        const nothing: Record<string, ioBroker.StateValue> = {
            sunlit: false,
            shading: false,
            share: 0,
            demand: 0,
            windows: '[]',
            position: this.settings.openPosition,
        };
        for (const [id] of gone) {
            const own = id.slice(this.namespace.length + 1);
            if (kept.includes(id)) {
                await this.setStateChangedAsync(own, nothing[own.slice(own.lastIndexOf('.') + 1)] ?? null, true);
            } else if (!kept.some(k => k.startsWith(`${id}.`))) {
                await this.delObjectAsync(own);
            }
        }
        if (kept.length) {
            this.log.warn(
                `Not in use any more, but kept because of their custom settings (e.g. history): ${kept.join(', ')}. Delete them yourself if you do not need them.`,
            );
        }
    }

    /**
     * The blinds of the windows of the plan. Windows that write to the same state share one blind; a window without
     * a state has one of its own that exists only in the states of the adapter.
     *
     * @param scene the house
     */
    private async buildShutters(scene: Scene): Promise<void> {
        const byId = new Map<string, Shutter>();
        const wanted = new Set<string>();
        for (const window of scene.windows) {
            const w = this.settings.windows[window.key];
            if (w && !w.enabled) {
                continue;
            }
            const id = w?.setId || `virtual:${window.key}`;
            const shutter = byId.get(id) ?? {
                id,
                setId: w?.setId ?? '',
                actualId: w?.setId ? w.actualId || w.setId : '',
                windows: [],
                shade: w?.shade ?? this.settings.shadePosition,
            };
            shutter.windows.push(window.key);
            byId.set(id, shutter);

            const own = `windows.${safeId(window.key)}`;
            const name = [window.roomName, window.name].filter(Boolean).join(': ');
            const state = (
                text: string,
                type: 'boolean' | 'number',
                role: string,
                def: boolean | number,
            ): ioBroker.SettableObject => ({
                type: 'state',
                common: { name: text, type, role, read: true, write: false, def },
                native: {},
            });
            for (const [sub, obj] of [
                ['', { type: 'channel', common: { name }, native: { window: window.key } }],
                ['.sunlit', state('The sun reaches a zone through this window', 'boolean', 'indicator', false)],
                [
                    '.share',
                    {
                        type: 'state',
                        common: {
                            name: 'Share of a zone that lies in the sun through this window',
                            type: 'number',
                            role: 'value',
                            unit: '%',
                            read: true,
                            write: false,
                            def: 0,
                        },
                        native: {},
                    },
                ],
                [
                    '.demand',
                    {
                        type: 'state',
                        common: {
                            name: 'Sun protection is wanted: 100 while the sun reaches a zone and the sensors agree, else 0',
                            type: 'number',
                            role: 'value',
                            unit: '%',
                            read: true,
                            write: false,
                            def: 0,
                        },
                        native: {},
                    },
                ],
                ['.shading', state('Its blind is, or would be, in sun protection', 'boolean', 'indicator', false)],
                [
                    '.position',
                    {
                        type: 'state',
                        common: {
                            name: 'Position the adapter wants its blind at',
                            type: 'number',
                            role: 'value.blind',
                            unit: '%',
                            read: true,
                            write: false,
                            def: this.settings.openPosition,
                        },
                        native: {},
                    },
                ],
            ] as [string, ioBroker.SettableObject][]) {
                wanted.add(`${this.namespace}.${own}${sub}`);
                await this.extendObject(`${own}${sub}`, obj);
            }
            if (!(await this.getStateAsync(`${own}.position`))) {
                await this.setState(`${own}.position`, this.settings.openPosition, true);
            }
        }
        for (const key of Object.keys(this.settings.windows)) {
            if (this.settings.windows[key].setId && !scene.windows.some(w => w.key === key)) {
                this.log.warn(`Window ${key} has a blind in the settings, but is not in the plan any more.`);
            }
        }
        await this.removeObjects('windows', wanted);
        this.shutters = [...byId.values()];
        for (const id of Object.keys(this.memory)) {
            if (!byId.has(id)) {
                delete this.memory[id];
            }
        }
    }

    private async loadPlan(): Promise<void> {
        this.clearTimeout(this.retry);
        this.retry = undefined;
        const { kind, instance, project, plan } = this.settings.source;
        const file = `${project}/${HOME3D_FILE}`;
        const options = {
            roofThickness: this.settings.roofThickness / 100,
            atticCeiling: this.settings.atticCeiling,
            solidRailing: this.settings.solidRailing,
        };
        try {
            let scene: Scene;
            if (kind === 'own') {
                scene = buildOwnScene(this.settings.ownPlan, options);
            } else {
                if (!(await this.fileExistsAsync(instance, file))) {
                    throw new PlanError(`${instance} has no file ${file}`);
                }
                const text = (await this.readFileAsync(instance, file))?.file?.toString() ?? '';
                scene = buildScene(readBuilding(JSON.parse(text), plan), options);
            }
            for (const warning of scene.warnings) {
                this.log.warn(`Plan of home3d: ${warning}`);
            }
            this.points.clear();
            for (const zone of this.settings.zones) {
                const floor = scene.floors.find(f => f.id === zone.floor);
                if (!floor) {
                    this.log.warn(`Zone ${zone.name}: its floor "${zone.floor}" is not in the plan, it is left out.`);
                    continue;
                }
                this.points.set(zone.id, zonePoints(zone, floor.elevation, this.settings.grid / 100));
            }
            await this.buildShutters(scene);
            for (const obstacle of this.settings.obstacles) {
                if (!scene.floors.some(f => f.id === obstacle.floor)) {
                    this.log.warn(
                        `Obstacle ${obstacle.name}: its floor "${obstacle.floor}" is not in the plan, it is left out.`,
                    );
                }
            }
            scene = withObstacles(scene, this.settings.obstacles);
            this.mirrors = trackedMirrors(scene, this.settings);
            for (const key of this.settings.mirrors) {
                if (!scene.mirrors.some(m => m.key === key)) {
                    this.log.warn(`Mirror ${key} is chosen in the settings, but is not in the plan any more.`);
                }
            }
            for (const { place, name, id } of this.settings.sensors) {
                if (place && !scene.floors.some(f => f.id === place.floor)) {
                    this.log.warn(`The floor of the light sensor "${name || id}" is not in the plan any more.`);
                }
            }
            this.scene = scene;
            this.sunLook = undefined;
            this.log.info(
                `Plan of ${kind === 'own' ? 'the settings' : `${instance}/${project}`} read: ${scene.floors.length} floors, ${scene.windows.length} windows, ${this.points.size} zones, ${this.mirrors.length} mirrors, ${scene.prisms.filter(p => p.kind === 'obstacle').length} obstacles.`,
            );
            await this.setState('info.connection', true, true);
        } catch (e: any) {
            // the last plan that could be read stays in use
            this.log.warn(`The plan cannot be read: ${e?.message || e}`);
            if (!this.scene) {
                await this.setState('info.connection', false, true);
            }
            if (!this.unloaded) {
                this.retry = this.setTimeout(() => this.readPlanAgain(), PLAN_RETRY);
            }
        }
    }

    /** Reads the plan and looks at the sun in it, from a place that cannot wait for it. */
    private readPlanAgain(): void {
        this.loadPlan()
            .then(() => this.look())
            .catch(e => this.log.error(`Reading the plan again failed: ${e}`));
    }

    /**
     * A state of a blind or a sensor. Of an adapter only what it has confirmed counts: anything else is a command
     * that nobody has carried out yet. In 0_userdata.0 nobody confirms, there every value counts.
     *
     * @param id id of the state
     * @param state the state, null or undefined if there is none
     */
    private takeState(id: string, state: ioBroker.State | null | undefined): void {
        if (!state || state.ack || id.startsWith('0_userdata.')) {
            this.takeValue(id, state?.val);
        }
    }

    /**
     * A value another state reports: a position of a blind, the brightness or the temperature.
     *
     * @param id id of the state
     * @param val its value
     */
    private takeValue(id: string, val: ioBroker.StateValue | undefined): void {
        const n = typeof val === 'boolean' ? Number(val) : typeof val === 'string' && val.trim() ? Number(val) : val;
        if (typeof n === 'number' && Number.isFinite(n)) {
            this.values.set(id, n);
        } else {
            this.values.delete(id);
        }
        this.settings.sensors.forEach((sensor, index) => {
            // the light sensors are asked together, see askLightSensors()
            if (sensor.id === id && sensor.enabled && !isLight(sensor)) {
                // a sensor that has said nothing yet does not hold the blinds back
                this.agrees.set(
                    index,
                    sensorAgrees(this.agrees.get(index) ?? true, this.values.get(id), sensor.on, sensor.off),
                );
            }
        });
    }

    /**
     * Asks the light sensors whether the sun shines. What they said last counts until one of them says something
     * else; every day one of them has to see the sun first.
     *
     * @param scene the house
     * @param place where the house stands
     * @param place.latitude its latitude
     * @param place.longitude its longitude
     */
    private askLightSensors(scene: Scene, place: { latitude: number; longitude: number }): void {
        const now = Date.now();
        if (!sunIsUp(sunPosition(now, place.latitude, place.longitude))) {
            this.words.clear();
            return;
        }
        this.settings.sensors.forEach((sensor, index) => {
            const value = this.values.get(sensor.id);
            if (!sensor.enabled || !isLight(sensor) || value === undefined) {
                return;
            }
            const seen =
                sensor.place && sensorSun(scene, sensor.place, now, place, { doorsOpen: this.settings.doorsOpen });
            const says = sensorSays(sensor, value, seen, sensor.covered);
            const { yes, no } = this.words.get(index) ?? { yes: 0, no: 0 };
            this.words.set(index, { yes: says === true ? now : yes, no: says === false ? now : no });
        });
    }

    /**
     * Whether the sun shines for some windows, as the light sensors say it that decide for them.
     *
     * @param windows keys of the windows; empty = the whole house
     */
    private sunny(windows: readonly string[]): boolean {
        const asked = this.settings.sensors.flatMap((sensor, index) =>
            sensor.enabled && isLight(sensor) && this.values.has(sensor.id) && decidesFor(sensor, windows)
                ? [this.words.get(index) ?? { yes: 0, no: 0 }]
                : [],
        );
        // without a light sensor, or with none that has said anything yet, nothing holds the blinds back
        return !asked.length || sunShines(asked);
    }

    /** Stores per sensor whether it agrees: the settings show it, above all what one in the shade said last. */
    private async tellSensors(): Promise<void> {
        const said: Record<string, boolean> = {};
        this.settings.sensors.forEach((sensor, index) => {
            const agrees = isLight(sensor)
                ? this.values.has(sensor.id) && this.sunny(sensor.windows)
                : this.agrees.get(index);
            if (sensor.enabled && agrees !== undefined) {
                said[sensor.id] = agrees;
            }
        });
        const text = JSON.stringify(said);
        if (text !== this.agreesStored) {
            await this.setState('info.sensors', text, true);
            this.agreesStored = text;
        }
    }

    /**
     * Follows the sun to the zones and shows what it does there.
     *
     * @param scene the house
     * @param place where the house stands
     * @param place.latitude its latitude
     * @param place.longitude its longitude
     */
    private async followSun(scene: Scene, place: { latitude: number; longitude: number }): Promise<SunLook> {
        const settings = this.settings;
        const sun = sunPosition(Date.now(), place.latitude, place.longitude);
        const toSun = lightVector(sun, scene.north);
        const up = sunIsHighEnough(sun, settings.minElevation);
        const found: SunLook = { up, needed: new Set(), shares: new Map() };
        // before anything is waited for: a plan that is read meanwhile takes it back
        this.sunLook = found;
        await this.setStateChangedAsync('sun.azimuth', Math.round(sun.azimuth * 10) / 10, true);
        await this.setStateChangedAsync('sun.elevation', Math.round(sun.elevation * 10) / 10, true);
        for (const zone of settings.zones) {
            const points = this.points.get(zone.id);
            if (!points) {
                continue;
            }
            const light =
                up && zone.enabled
                    ? zoneLight(scene, points, toSun, { doorsOpen: settings.doorsOpen, mirrors: this.mirrors })
                    : { facing: 0, lit: 0, byWindow: {}, open: 0 };
            const windows = zoneWindows(zone, light);
            for (const [key, count] of Object.entries(light.byWindow)) {
                if (!zone.windows.length || zone.windows.includes(key)) {
                    found.shares.set(key, Math.max(found.shares.get(key) ?? 0, (count / light.facing) * 100));
                }
            }
            for (const key of windows) {
                found.needed.add(key);
            }
            const id = `zones.${zone.id}`;
            await this.setStateChangedAsync(`${id}.sunlit`, windows.length > 0, true);
            await this.setStateChangedAsync(
                `${id}.share`,
                light.facing ? Math.round((light.lit / light.facing) * 100) : 0,
                true,
            );
            await this.setStateChangedAsync(`${id}.windows`, JSON.stringify(windows), true);
        }
        return found;
    }

    /** One look: where the sun lies, if it is time to follow it again, what the sensors say and what the blinds do. */
    private async look(): Promise<void> {
        if (this.busy || this.unloaded || !this.scene || !this.place) {
            return;
        }
        this.busy = true;
        try {
            const { up, needed, shares } = this.sunLook ?? (await this.followSun(this.scene, this.place));
            this.askLightSensors(this.scene, this.place);
            await this.tellSensors();
            const now = Date.now();
            const settings = this.settings;

            for (const shutter of this.shutters) {
                const sunlit = shutter.windows.some(key => needed.has(key));
                // a sensor decides for all windows, or for those it is set for
                const sensors = settings.sensors.every(
                    (s, index) =>
                        !s.enabled || isLight(s) || !decidesFor(s, shutter.windows) || (this.agrees.get(index) ?? true),
                );
                const wanted = this.enabled && up && sensors && this.sunny(shutter.windows);
                const rules: ShutterRules = {
                    shade: shutter.shade,
                    open: settings.openPosition,
                    delayOn: settings.delayOn * 60_000,
                    delayOff: settings.delayOff * 60_000,
                    endAction: settings.endAction,
                    tolerance: TOLERANCE,
                    settle: SETTLE,
                };
                const before = this.memory[shutter.id] ?? IDLE;
                const step = shutterStep(before, rules, {
                    now,
                    need: wanted && sunlit,
                    position: shutter.actualId ? this.values.get(shutter.actualId) : undefined,
                });
                this.memory[shutter.id] = step.memory;
                if (step.set !== undefined) {
                    const what = step.memory.phase === 'shading' ? 'sun protection' : 'sun is gone';
                    if (shutter.setId) {
                        this.log.info(`${shutter.setId}: ${what}, position ${step.set}`);
                        await this.setForeignStateAsync(shutter.setId, step.set, false);
                    } else {
                        this.log.debug(`${shutter.windows.join(', ')}: ${what}, position ${step.set}`);
                    }
                } else if (before.phase !== step.memory.phase) {
                    this.log.debug(`${shutter.id}: ${before.phase} -> ${step.memory.phase}`);
                }
                const shading = step.memory.phase === 'shading' || step.memory.phase === 'waitOff';
                for (const key of shutter.windows) {
                    const id = `windows.${safeId(key)}`;
                    await this.setStateChangedAsync(`${id}.sunlit`, needed.has(key), true);
                    await this.setStateChangedAsync(`${id}.share`, Math.round((shares.get(key) ?? 0) * 10) / 10, true);
                    // for a shutter control adapter: what is wanted now, without the waiting times, which are its job
                    await this.setStateChangedAsync(`${id}.demand`, wanted && needed.has(key) ? 100 : 0, true);
                    await this.setStateChangedAsync(`${id}.shading`, shading, true);
                    if (step.set !== undefined) {
                        await this.setStateChangedAsync(`${id}.position`, step.set, true);
                    }
                }
            }
            const text = JSON.stringify(this.memory);
            if (text !== this.memoryStored) {
                this.memoryStored = text;
                await this.setState('info.shutters', text, true);
            }
        } catch (e: any) {
            // it may have failed half way
            this.sunLook = undefined;
            this.log.error(`Looking at the sun failed: ${e?.stack || e}`);
        } finally {
            this.busy = false;
        }
    }

    /**
     * Is called when adapter shuts down - callback has to be called under any circumstances!
     *
     * @param callback has to be called when everything is cleaned up
     */
    private onUnload(callback: () => void): void {
        try {
            this.unloaded = true;
            this.clearInterval(this.timer);
            this.clearTimeout(this.retry);
            callback();
        } catch {
            callback();
        }
    }

    /**
     * Is called if a subscribed state changes
     *
     * @param id id of the state
     * @param state the new state, null or undefined if it was deleted
     */
    private onStateChange(id: string, state: ioBroker.State | null | undefined): void {
        if (id === `${this.namespace}.enabled`) {
            if (state && !state.ack) {
                this.enabled = state.val !== false;
                this.setState('enabled', this.enabled, true).catch(e =>
                    this.log.error(`The state enabled cannot be confirmed: ${e}`),
                );
                void this.look();
            }
            return;
        }
        this.takeState(id, state);
    }

    /**
     * A message to the adapter. The only one it answers is `getStateUsages`: admin asks where states are used.
     *
     * @param obj the message
     */
    private onMessage(obj: ioBroker.Message): void {
        if (obj?.command !== 'getStateUsages' || !obj.callback) {
            return;
        }
        const request = (typeof obj.message === 'object' && obj.message) || {};
        const names = windowNames(this.scene?.windows ?? []);
        this.sendTo(
            obj.from,
            obj.command,
            stateUsages(this.namespace, this.config, request as UsagesRequest, names),
            obj.callback,
        );
    }

    /**
     * A file of another instance changed. Only the plan of home3d is subscribed.
     *
     * @param id instance
     * @param fileName path
     */
    private onFileChange(id: string, fileName: string): void {
        if (id === this.watched?.instance && fileName === this.watched.file) {
            this.readPlanAgain();
        }
    }
}

if (require.main !== module) {
    // Export the constructor in compact mode
    module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new SunShading(options);
} else {
    // otherwise start the instance directly
    (() => new SunShading())();
}
