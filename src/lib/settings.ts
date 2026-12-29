/**
 * The settings of an instance as the adapter and its admin page share them: types, defaults and the check of what
 * is stored. Pure logic, also used in the browser.
 */

import type { Obstacle } from './obstacles';
import { EMPTY_PLAN, readOwnPlan, type OwnPlan } from './own-plan';
import type { SensorPlace } from './sensor-light';
import type { Zone } from './zones';

/**
 * A mirror the user puts into the house himself: an upright rectangle that can be turned and leaned back.
 */
export type MirrorSetting = {
    id: string;
    name: string;
    /** id of the floor of the plan it hangs on */
    floor: string;
    /** middle in the plan (m) */
    x: number;
    z: number;
    /** width and height of the glass (m) */
    w: number;
    h: number;
    /** lower edge above the floor (m) */
    bottom: number;
    /** degrees, clockwise as the plan shows it; at 0 it looks downwards in the plan */
    rotation: number;
    /** degrees it leans back: 0 = upright, 90 = lying and looking up */
    tilt: number;
    enabled: boolean;
};

/** Where the plan comes from: a project of an instance of home3d. */
export type PlanSource = {
    /** a plan of home3d, or the plan the user drew in the settings of this adapter */
    kind: 'home3d' | 'own';
    /** e.g. "home3d.0" */
    instance: string;
    /** folder of the project in the files of that instance, e.g. "default" */
    project: string;
    /** id of the plan in the project; empty = the first one */
    plan: string;
};

/** The blind of a window. */
export type WindowSetting = {
    /**
     * state the position is written to; empty = no blind is moved, the adapter only shows in its own states what it
     * would do (for a script, or a window without a motor)
     */
    setId: string;
    /** state the position is read from; empty = the state it is written to */
    actualId: string;
    /** position for sun protection; null = the general one */
    shade: number | null;
    /** false: the adapter leaves this blind alone */
    enabled: boolean;
};

/**
 * A sensor that says whether shading is wanted: illuminance, UV index, radiation, temperature, or anything else
 * that is a number. It agrees from `on` on and until the value has passed `off`; with `on` below `off` it is the
 * other way round (a sensor that must stay under a limit, like wind).
 */
export type SensorRule = {
    /** state with the value */
    id: string;
    name: string;
    on: number;
    off: number;
    /** keys of the windows it decides for; empty = all windows */
    windows: string[];
    enabled: boolean;
    /** only for a light sensor outdoors: its limits then count for a surface that faces the sun, see sensorSun() */
    place?: SensorPlace;
    /** only for a light sensor behind a blind: bright, it says that the sun shines; dark, it says nothing */
    covered?: boolean;
};

export type EndAction = 'restore' | 'open' | 'none';

export type Settings = {
    source: PlanSource;
    /** the plan the user drew himself; used if the source says so */
    ownPlan: OwnPlan;
    zones: Zone[];
    /** by the key of the window: "<floor id>/<opening id>" or "roof/<roof window id>" */
    windows: Record<string, WindowSetting>;
    /** position of a blind for sun protection and when it is open (as the blinds count, usually 0 … 100) */
    shadePosition: number;
    openPosition: number;
    /** minutes the sun must lie on a zone before the blind moves, and be gone before it moves back */
    delayOn: number;
    delayOff: number;
    /** what happens when the sun is gone: back to where the blind was, open it, or leave it */
    endAction: EndAction;
    /** below this height of the sun (degrees) nothing is shaded */
    minElevation: number;
    /** sensors that all must agree before anything is shaded: brightness, UV, radiation, temperature … */
    sensors: SensorRule[];
    /** keys of the mirrors of home3d that throw the sun on: "<floor id>/<furniture id>" */
    mirrors: string[];
    /** mirrors put in by the user */
    ownMirrors: MirrorSetting[];
    /** boxes of the user that let no sun through */
    obstacles: Obstacle[];
    /** seconds after which the sun is followed again; the sensors are looked at more often, see rhythm() */
    interval: number;
    /** distance of the points on a zone (cm) */
    grid: number;
    doorsOpen: boolean;
    atticCeiling: boolean;
    solidRailing: boolean;
    /** thickness of the roof (cm) */
    roofThickness: number;
};

export const DEFAULT_SETTINGS: Settings = {
    source: { kind: 'home3d', instance: '', project: '', plan: '' },
    ownPlan: EMPTY_PLAN,
    zones: [],
    windows: {},
    shadePosition: 20,
    openPosition: 100,
    delayOn: 2,
    delayOff: 15,
    endAction: 'restore',
    minElevation: 3,
    sensors: [],
    mirrors: [],
    ownMirrors: [],
    obstacles: [],
    interval: 60,
    grid: 5,
    doorsOpen: true,
    atticCeiling: true,
    solidRailing: false,
    roofThickness: 25,
};

/** The sensors and the waiting times are looked at after this time at the latest (s). */
const SENSORS_AT_LATEST = 60;

/**
 * How often the adapter does something: the sun is followed as often as it is set, the sensors and the waiting times
 * are looked at in between if that is longer than a minute.
 *
 * @param interval seconds after which the sun is followed again
 * @returns seconds between two steps, and with every how many of them the sun is followed
 */
export function rhythm(interval: number): { step: number; sunEvery: number } {
    const sunEvery = Math.max(1, Math.ceil(interval / SENSORS_AT_LATEST));
    return { step: interval / sunEvery, sunEvery };
}

type Json = Record<string, unknown>;
const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v.slice(0, 300) : fallback);

function number(v: unknown, fallback: number, min = -1e6, max = 1e6): number {
    const n = typeof v === 'string' && v.trim() ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/**
 * A list of keys as it is stored: only its texts.
 *
 * @param v what is stored
 */
function keys(v: unknown): string[] {
    return Array.isArray(v) ? v.filter(k => typeof k === 'string' && k).map(k => String(k)) : [];
}

/**
 * Where a light sensor is, or undefined if it has no place in the plan.
 *
 * @param v what is stored
 */
export function readSensorPlace(v: unknown): SensorPlace | undefined {
    if (!isRecord(v)) {
        return undefined;
    }
    const x = number(v.x, NaN);
    const z = number(v.z, NaN);
    if (Number.isNaN(x) || Number.isNaN(z)) {
        return undefined;
    }
    return {
        floor: text(v.floor),
        x,
        z,
        height: number(v.height, 0, -100, 100),
        tilt: number(v.tilt, 0, 0, 90),
        direction: ((number(v.direction, 180) % 360) + 360) % 360,
    };
}

/**
 * An id that can be part of an object id.
 *
 * @param v any text
 */
export function safeId(v: string): string {
    return v.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || '_';
}

/**
 * The id of a zone, a mirror or an obstacle: the stored one, or for a new one its kind and a number, the same in
 * every language. No two are the same, also not if capital and small letters are not told apart.
 *
 * @param v what is stored
 * @param kind what it is, e.g. "zone"
 * @param used ids already taken, in small letters; this one is added
 */
function freeId(v: Json, kind: string, used: Set<string>): string {
    const stored = text(v.id) && safeId(text(v.id));
    let n = stored ? 2 : used.size + 1;
    let id = stored || `${kind}_${n}`;
    while (used.has(id.toLowerCase())) {
        id = `${stored || kind}_${n++}`;
    }
    used.add(id.toLowerCase());
    return id;
}

/**
 * A zone as it is stored, checked. Null if it has no size.
 *
 * @param v what is stored
 * @param used ids already taken; the id of this zone is added
 */
export function readZone(v: unknown, used: Set<string>): Zone | null {
    if (!isRecord(v)) {
        return null;
    }
    const w = number(v.w, 0, 0, 100);
    const d = number(v.d, 0, 0, 100);
    const bottom = number(v.bottom, 0, -50, 100);
    const top = number(v.top, 0, -50, 100);
    // a box may be flat in one direction (a patch of floor, a screen), but not in two
    if ([w, d, Math.abs(top - bottom)].filter(x => x > 0).length < 2) {
        return null;
    }
    const id = freeId(v, 'zone', used);
    return {
        id,
        name: text(v.name) || id,
        floor: text(v.floor),
        x: number(v.x, 0),
        z: number(v.z, 0),
        w,
        d,
        rotation: number(v.rotation, 0, -360, 360),
        bottom: Math.min(bottom, top),
        top: Math.max(bottom, top),
        windows: keys(v.windows),
        minShare: number(v.minShare, 0, 0, 100),
        enabled: v.enabled !== false,
    };
}

/**
 * A mirror of the user as it is stored, checked. Null if it has no size.
 *
 * @param v what is stored
 * @param used ids already taken; the id of this mirror is added
 */
export function readMirror(v: unknown, used: Set<string>): MirrorSetting | null {
    if (!isRecord(v)) {
        return null;
    }
    const w = number(v.w, 0, 0, 50);
    const h = number(v.h, 0, 0, 50);
    if (!(w > 0) || !(h > 0)) {
        return null;
    }
    const id = freeId(v, 'mirror', used);
    return {
        id,
        name: text(v.name) || id,
        floor: text(v.floor),
        x: number(v.x, 0),
        z: number(v.z, 0),
        w,
        h,
        bottom: number(v.bottom, 0, -50, 100),
        rotation: number(v.rotation, 0, -360, 360),
        tilt: number(v.tilt, 0, -90, 90),
        enabled: v.enabled !== false,
    };
}

/** Smallest size of an obstacle in every direction (m): thinner, a ray would not find it. */
const OBSTACLE_MIN = 0.01;

/**
 * An obstacle as it is stored, checked. Null if it is not a body: it needs a size in all three directions.
 *
 * @param v what is stored
 * @param used ids already taken; the id of this obstacle is added
 */
export function readObstacle(v: unknown, used: Set<string>): Obstacle | null {
    if (!isRecord(v)) {
        return null;
    }
    const w = number(v.w, 0, 0, 100);
    const d = number(v.d, 0, 0, 100);
    const bottom = number(v.bottom, 0, -50, 100);
    const top = number(v.top, 0, -50, 100);
    if (w < OBSTACLE_MIN || d < OBSTACLE_MIN || Math.abs(top - bottom) < OBSTACLE_MIN) {
        return null;
    }
    const id = freeId(v, 'obstacle', used);
    return {
        id,
        name: text(v.name) || id,
        floor: text(v.floor),
        x: number(v.x, 0),
        z: number(v.z, 0),
        w,
        d,
        rotation: number(v.rotation, 0, -360, 360),
        bottom: Math.min(bottom, top),
        top: Math.max(bottom, top),
        enabled: v.enabled !== false,
    };
}

/**
 * The settings of an instance, checked, with defaults for what is missing.
 *
 * @param native the native part of the instance object
 */
export function readSettings(native: unknown): Settings {
    const n = isRecord(native) ? native : {};
    const d = DEFAULT_SETTINGS;
    const source = isRecord(n.source) ? n.source : {};
    const used = new Set<string>();
    const usedMirrors = new Set<string>();
    const usedObstacles = new Set<string>();
    const windows: Record<string, WindowSetting> = {};
    for (const [key, v] of Object.entries(isRecord(n.windows) ? n.windows : {})) {
        if (isRecord(v)) {
            windows[key] = {
                setId: text(v.setId).trim(),
                actualId: text(v.actualId).trim(),
                shade: v.shade === null || v.shade === undefined || v.shade === '' ? null : number(v.shade, 0),
                enabled: v.enabled !== false,
            };
        }
    }
    const end = n.endAction === 'open' || n.endAction === 'none' ? n.endAction : 'restore';
    return {
        source: {
            kind: source.kind === 'own' ? 'own' : 'home3d',
            instance: text(source.instance),
            project: text(source.project),
            plan: text(source.plan),
        },
        ownPlan: readOwnPlan(n.ownPlan),
        zones: (Array.isArray(n.zones) ? n.zones : []).map(z => readZone(z, used)).filter(z => z !== null),
        windows,
        shadePosition: number(n.shadePosition, d.shadePosition),
        openPosition: number(n.openPosition, d.openPosition),
        delayOn: number(n.delayOn, d.delayOn, 0, 1440),
        delayOff: number(n.delayOff, d.delayOff, 0, 1440),
        endAction: end,
        minElevation: number(n.minElevation, d.minElevation, 0, 90),
        sensors: (Array.isArray(n.sensors) ? n.sensors : [])
            .filter(isRecord)
            .map(s => {
                const place = readSensorPlace(s.place);
                return {
                    id: text(s.id).trim(),
                    name: text(s.name),
                    on: number(s.on, 0),
                    off: number(s.off, number(s.on, 0)),
                    windows: keys(s.windows),
                    enabled: s.enabled !== false,
                    ...(place && { place }),
                    ...(!place && s.covered === true && { covered: true }),
                };
            })
            .filter(s => s.id),
        mirrors: keys(n.mirrors),
        ownMirrors: (Array.isArray(n.ownMirrors) ? n.ownMirrors : [])
            .map(m => readMirror(m, usedMirrors))
            .filter(m => m !== null),
        obstacles: (Array.isArray(n.obstacles) ? n.obstacles : [])
            .map(o => readObstacle(o, usedObstacles))
            .filter(o => o !== null),
        interval: number(n.interval, d.interval, 10, 3600),
        grid: number(n.grid, d.grid, 1, 100),
        doorsOpen: n.doorsOpen !== false,
        atticCeiling: n.atticCeiling !== false,
        solidRailing: n.solidRailing === true,
        roofThickness: number(n.roofThickness, d.roofThickness, 0, 200),
    };
}
