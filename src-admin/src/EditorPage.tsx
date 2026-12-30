import React from 'react';
import {
    Alert,
    Box,
    Checkbox,
    CircularProgress,
    FormControl,
    FormControlLabel,
    IconButton,
    InputLabel,
    MenuItem,
    Paper,
    Select,
    Slider,
    Switch,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    Tooltip,
    Typography,
} from '@mui/material';
import { FitScreen, Pause, PlayArrow, Refresh } from '@mui/icons-material';
import { ownMirror, trackedMirrors } from '../../src/lib/mirrors';
import { sensorSun, type SensorPlace } from '../../src/lib/sensor-light';
import { withObstacles, type Obstacle } from '../../src/lib/obstacles';
import { buildOwnScene, OWN_FLOOR, readOwnPlan, type OwnPlan } from '../../src/lib/own-plan';
import type { Scene, SceneOptions } from '../../src/lib/scene';
import {
    readMirror,
    readObstacle,
    readZone,
    type MirrorSetting,
    type PlanSource,
    type Settings,
} from '../../src/lib/settings';
import { lightVector, sunIsHighEnough, sunIsUp, sunPosition } from '../../src/lib/sun';
import type { Zone } from '../../src/lib/zones';
import { MirrorForm, ObstacleForm, OwnWindowForm, SlabForm, WallForm } from './ItemForms';
import { computeLight, computePatches, type Patches, type ZoneResult } from './light';
import { COLORS, formatNumber, type Selection, type Tool, type Translate } from './look';
import NumberInput from './NumberInput';
import { changeOwn, removeOwn, type OwnPick } from './own-edit';
import type { Box as PlanBox, Point } from './plan-geometry';
import PlanView from './PlanView';
import { litShare } from './sampling';
import SceneView, { type SceneShow, type Shown } from './SceneView';
import { clockMinutes, clockText, dayText, minutesOf, timeOf } from './sun-time';
import { loadView, storeView } from './view-store';
import { windowLabel } from './WindowSelect';
import { addZone, changeZone, duplicateZone, freeName } from './zone-edit';
import ZoneForm from './ZoneForm';

export interface EditorPageProps {
    t: Translate;
    lang: string;
    dark: boolean;
    settings: Settings;
    instances: string[];
    projects: string[];
    plans: { id: string; name: string }[];
    loading: boolean;
    /** why there is no plan */
    error?: string;
    /** the house as the settings give it */
    scene?: Scene;
    /** how the house is built from a plan, as set in the tab for the geometry */
    sceneOptions: SceneOptions;
    /** where the house stands; undefined if the system settings do not say */
    position?: { latitude: number; longitude: number };
    /** time zone of the house: day and time are shown and typed in with it */
    zone: string;
    onSource: (source: PlanSource) => void;
    onReload: () => void;
    onZones: (zones: Zone[]) => void;
    /** keys of the mirrors of home3d that are followed */
    onMirrors: (keys: string[]) => void;
    onOwnMirrors: (mirrors: MirrorSetting[]) => void;
    onObstacles: (obstacles: Obstacle[]) => void;
    /** the light sensors that have a place in the plan, with their row in the settings */
    lightSensors: { index: number; name: string; place: SensorPlace }[];
    onLightSensor: (index: number, place: SensorPlace) => void;
    onOwnPlan: (plan: OwnPlan) => void;
}

/** Points per zone that are followed: all of it when nothing moves, fewer while something is dragged or played. */
const POINTS_STILL = 20000;
const POINTS_MOVING = 2000;
/** The light of the windows on floors and walls: the size of the cells they are cut into (m) and their number. */
const PATCH_STILL = { grid: 0.1, maxCells: 5000, depth: 2, kinkDepth: 1, maxRays: 20000, mirrorRays: 4000 };
const PATCH_MOVING = { grid: 0.3, maxCells: 600, depth: 1, kinkDepth: 1, maxRays: 2400, mirrorRays: 500 };
/** The fine light is followed when nothing has changed for this long (ms). */
const PATCH_REST = 250;
/** Under this name the browser keeps how long following the light of the windows took last. */
const PATCH_TIMING = 'sun-shading:patches';
/** Least time between two calculations (ms). */
const PACE = 100;
const VIEW_HEIGHT = 460;
/** Minutes the clock goes on with every step of playing. */
const PLAY_STEP = 5;
/** What a new mirror starts with (m). */
const NEW_MIRROR = { w: 0.8, h: 1.4, bottom: 0.4 };
/** How high a new obstacle is (m). */
const NEW_OBSTACLE = { bottom: 0, top: 1 };

const EMPTY: Record<string, ZoneResult> = {};

function Choice(props: {
    label: string;
    value: string;
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
    testId: string;
    disabled?: boolean;
}): React.JSX.Element {
    return (
        <FormControl
            variant="standard"
            size="small"
            sx={{ minWidth: 150 }}
            disabled={props.disabled}
        >
            <InputLabel shrink>{props.label}</InputLabel>
            <Select
                value={props.options.some(o => o.value === props.value) ? props.value : ''}
                displayEmpty
                onChange={e => props.onChange(e.target.value)}
                data-testid={props.testId}
            >
                {props.options.map(o => (
                    <MenuItem
                        key={o.value}
                        value={o.value}
                    >
                        {o.label}
                    </MenuItem>
                ))}
            </Select>
        </FormControl>
    );
}

/** The plan with the zones in 2D and 3D, the sun over it, and what it does on every zone. */
export default function EditorPage(props: EditorPageProps): React.JSX.Element {
    const { t, lang, settings } = props;
    const { source, zones: stored, ownMirrors: storedMirrors, obstacles: storedObstacles } = settings;
    const own = source.kind === 'own';

    const [floor, setFloor] = React.useState('');
    const [selection, setSelection] = React.useState<Selection>();
    const [tool, setTool] = React.useState<Tool>('select');
    // what is being dragged, until the mouse lets go
    const [draggedZone, setDraggedZone] = React.useState<Zone>();
    const [draggedMirror, setDraggedMirror] = React.useState<MirrorSetting>();
    const [draggedSensor, setDraggedSensor] = React.useState<{ index: number; place: SensorPlace }>();
    const [draggedObstacle, setDraggedObstacle] = React.useState<Obstacle>();
    const [draggedPlan, setDraggedPlan] = React.useState<OwnPlan>();
    const [fit, setFit] = React.useState(0);
    const [view] = React.useState(loadView);
    const [show, setShow] = React.useState<SceneShow>({
        roof: view.roof,
        ceilings: view.ceilings,
        furniture: view.furniture,
        rays: view.rays,
        patches: view.patches,
        hiddenFloors: [],
    });
    // the roof is taken away like a floor; how it looks while it is there is kept
    const [roofOn, setRoofOn] = React.useState(view.roofOn);
    const sceneShow = React.useMemo<SceneShow>(() => (roofOn ? show : { ...show, roof: 'hidden' }), [show, roofOn]);
    const { zone } = props;
    const [mode, setMode] = React.useState<'now' | 'pick'>('now');
    const [now, setNow] = React.useState(() => Date.now());
    const [day, setDay] = React.useState(() => dayText(Date.now(), zone));
    const [minutes, setMinutes] = React.useState(() => minutesOf(Date.now(), zone));
    /** the time field while nothing complete stands in it */
    const [noClock, setNoClock] = React.useState(false);
    const [playing, setPlaying] = React.useState(false);
    /** the house drawn dim, so that the light stands out */
    const [spotlight, setSpotlight] = React.useState(view.spotlight);
    React.useEffect(() => {
        const { roof, ceilings, furniture, rays, patches: sunlight } = show;
        storeView({ roof, ceilings, furniture, rays, patches: sunlight, roofOn, spotlight });
    }, [show, roofOn, spotlight]);
    const [results, setResults] = React.useState(EMPTY);
    const [patches, setPatches] = React.useState<Patches>();

    const plan = own ? (draggedPlan ?? settings.ownPlan) : undefined;
    const { sceneOptions } = props;
    const obstacles = React.useMemo(
        () =>
            draggedObstacle
                ? storedObstacles.map(o => (o.id === draggedObstacle.id ? draggedObstacle : o))
                : storedObstacles,
        [storedObstacles, draggedObstacle],
    );
    // while the own plan is dragged, the house follows it
    const house = React.useMemo(() => {
        if (!own || !draggedPlan) {
            return props.scene;
        }
        try {
            return buildOwnScene(readOwnPlan(draggedPlan), sceneOptions);
        } catch {
            return props.scene;
        }
    }, [own, draggedPlan, props.scene, sceneOptions]);
    // the obstacles stand in the house: the sun stops at them here as it does in the adapter
    const scene = React.useMemo(() => house && withObstacles(house, obstacles), [house, obstacles]);
    const floors = scene?.floors ?? [];
    const floorId = floors.some(f => f.id === floor)
        ? floor
        : (floors.find(f => f.elevation >= 0)?.id ?? floors[0]?.id ?? '');
    const floorName = (id: string): string =>
        floors.find(f => f.id === id)?.name || (id === OWN_FLOOR ? t('ownFloor') : id);
    const viewKey = own ? 'own' : `${source.instance}/${source.project}/${source.plan}`;
    const zones = React.useMemo(
        () => (draggedZone ? stored.map(z => (z.id === draggedZone.id ? draggedZone : z)) : stored),
        [stored, draggedZone],
    );
    const ownMirrors = React.useMemo(
        () => (draggedMirror ? storedMirrors.map(m => (m.id === draggedMirror.id ? draggedMirror : m)) : storedMirrors),
        [storedMirrors, draggedMirror],
    );

    React.useEffect(() => {
        if (mode !== 'now') {
            return undefined;
        }
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(timer);
    }, [mode]);

    React.useEffect(() => {
        if (!playing || mode !== 'pick') {
            return undefined;
        }
        const timer = setInterval(() => setMinutes(m => (m + PLAY_STEP) % 1440), 2 * PACE);
        return () => clearInterval(timer);
    }, [playing, mode]);

    // a tool of the own plan is no use in a plan of home3d
    React.useEffect(() => {
        setTool('select');
        setSelection(undefined);
    }, [own]);

    const time = mode === 'now' ? now : (timeOf(day, minutes, zone) ?? now);
    const timeText = new Date(time).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone });
    // the fields always show the time the sun is drawn for; changing one of them goes there
    const shownDay = mode === 'now' ? dayText(now, zone) : day;
    const shownMinutes = mode === 'now' ? minutesOf(now, zone) : minutes;
    const goTo = (toDay: string, toMinutes: number): void => {
        setDay(toDay);
        setMinutes(toMinutes);
        setMode('pick');
    };
    const sun = React.useMemo(
        () => props.position && sunPosition(time, props.position.latitude, props.position.longitude),
        [time, props.position],
    );
    const up = !!sun && sunIsUp(sun);
    const planSensors = props.lightSensors.map(s => {
        const place = draggedSensor?.index === s.index ? draggedSensor.place : s.place;
        const { position } = props;
        const seen = scene && position && sensorSun(scene, place, time, position, { doorsOpen: settings.doorsOpen });
        return { ...s, place, lit: seen?.sees === 'sun' };
    });
    const north = scene?.north;
    const toSun = React.useMemo(
        () => (north !== undefined && sun && up ? lightVector(sun, north) : undefined),
        [north, sun, up],
    );
    /** high enough for the adapter to shade at all */
    const counts = !!sun && sunIsHighEnough(sun, settings.minElevation);
    const homeMirrors = settings.mirrors;
    const tracked = React.useMemo(
        () => (scene ? trackedMirrors(scene, { mirrors: homeMirrors, ownMirrors }) : []),
        [scene, homeMirrors, ownMirrors],
    );
    const mirrorSet = React.useMemo(() => new Set(homeMirrors), [homeMirrors]);
    const chosenMirrorId = selection?.kind === 'mirror' ? selection.id : undefined;
    const mirrorList = React.useMemo(
        () =>
            scene
                ? [
                      ...scene.mirrors.map(mirror => ({ mirror, on: homeMirrors.includes(mirror.key) })),
                      ...ownMirrors.flatMap(m => {
                          const at = scene.floors.find(f => f.id === m.floor);
                          return at
                              ? [{ mirror: ownMirror(m, at.elevation), on: m.enabled, chosen: m.id === chosenMirrorId }]
                              : [];
                      }),
                  ]
                : [],
        [scene, homeMirrors, ownMirrors, chosenMirrorId],
    );

    // the sun on the zones, not more often than the page can take
    const last = React.useRef(0);
    const moving =
        !!draggedZone || !!draggedMirror || !!draggedObstacle || !!draggedPlan || (playing && mode === 'pick');
    const showPatches = show.patches;
    React.useEffect(() => {
        if (!scene || !toSun) {
            setResults(EMPTY);
            return undefined;
        }
        const timer = setTimeout(
            () => {
                last.current = performance.now();
                try {
                    setResults(
                        computeLight(scene, zones, toSun, {
                            grid: settings.grid / 100,
                            doorsOpen: settings.doorsOpen,
                            mirrors: tracked,
                            maxPoints: moving ? POINTS_MOVING : POINTS_STILL,
                            ignored: Object.keys(settings.windows).filter(key => !settings.windows[key].enabled),
                        }),
                    );
                } catch (e) {
                    console.error('sun-shading: light', e);
                    setResults(EMPTY);
                }
            },
            Math.max(0, PACE - (performance.now() - last.current)),
        );
        return () => clearTimeout(timer);
    }, [scene, zones, toSun, settings.grid, settings.doorsOpen, settings.windows, tracked, moving]);

    // the light of the windows on floors and walls: coarse at once, fine when nothing has changed for a moment
    const lastPatches = React.useRef(0);
    const doorsOpen = settings.doorsOpen;
    React.useEffect(() => {
        if (!scene || !toSun || !showPatches) {
            setPatches(undefined);
            return undefined;
        }
        const follow = (how: typeof PATCH_STILL): void => {
            const start = performance.now();
            lastPatches.current = start;
            try {
                const found = computePatches(scene, toSun, { doorsOpen, mirrors: tracked, ...how });
                setPatches(found);
                // only the last one, for looking at it in the developer tools
                performance.clearMeasures(PATCH_TIMING);
                performance.measure(PATCH_TIMING, {
                    start,
                    end: performance.now(),
                    detail: { rays: found.rays, mirrorRays: found.mirrorRays, fine: how === PATCH_STILL },
                });
            } catch (e) {
                console.error('sun-shading: patches', e);
                setPatches(undefined);
            }
        };
        const soon = Math.max(0, PACE - (performance.now() - lastPatches.current));
        const coarse = setTimeout(() => follow(PATCH_MOVING), soon);
        const fine = moving ? undefined : setTimeout(() => follow(PATCH_STILL), soon + PATCH_REST);
        return () => {
            clearTimeout(coarse);
            clearTimeout(fine);
        };
    }, [scene, toSun, doorsOpen, tracked, moving, showPatches]);

    const hotZones = React.useMemo(
        () => new Set(counts ? Object.keys(results).filter(id => results[id].windows.length) : []),
        [results, counts],
    );
    const litZones = React.useMemo(
        () => new Set(Object.keys(results).filter(id => results[id].light.lit > 0)),
        [results],
    );
    const litWindows = React.useMemo(() => new Set(patches?.windows ?? []), [patches]);
    const hotWindows = React.useMemo(
        () => new Set(counts ? Object.values(results).flatMap(r => r.windows) : []),
        [results, counts],
    );

    const changeZoneById = (id: string, patch: Partial<Zone>): void =>
        props.onZones(changeZone(stored, id, patch, readZone));
    const changeMirror = (id: string, patch: Partial<MirrorSetting>): void =>
        props.onOwnMirrors(changeZone(storedMirrors, id, patch, readMirror));
    const changeObstacle = (id: string, patch: Partial<Obstacle>): void =>
        props.onObstacles(changeZone(storedObstacles, id, patch, readObstacle));
    const createObstacle = (box: PlanBox): void => {
        const added = addZone(
            storedObstacles,
            {
                ...box,
                ...NEW_OBSTACLE,
                name: freeName(storedObstacles, t('obstacleNew')),
                floor: floorId,
                enabled: true,
            },
            readObstacle,
        );
        setTool('select');
        if (added.id) {
            props.onObstacles(added.zones);
            setSelection({ kind: 'obstacle', id: added.id });
        }
    };
    const createZone = (box: PlanBox): void => {
        const added = addZone(
            stored,
            {
                ...box,
                name: freeName(stored, t('zoneNew')),
                floor: floorId,
                bottom: 0,
                top: 0.5,
                windows: [],
                minShare: 5,
                enabled: true,
            },
            readZone,
        );
        setTool('select');
        if (added.id) {
            props.onZones(added.zones);
            setSelection({ kind: 'zone', id: added.id });
        }
    };
    const createMirror = (at: Point): void => {
        const added = addZone(
            storedMirrors,
            {
                ...NEW_MIRROR,
                name: freeName(storedMirrors, t('mirrorNew')),
                floor: floorId,
                x: at[0],
                z: at[1],
                rotation: 0,
                tilt: 0,
                enabled: true,
            },
            readMirror,
        );
        setTool('select');
        if (added.id) {
            props.onOwnMirrors(added.zones);
            setSelection({ kind: 'mirror', id: added.id });
        }
    };
    const onPlan = (next: OwnPlan, done: boolean, select?: OwnPick): void => {
        if (!done) {
            setDraggedPlan(next);
            return;
        }
        setDraggedPlan(undefined);
        if (next !== settings.ownPlan) {
            props.onOwnPlan(next);
        }
        if (select) {
            setSelection(select);
            // walls are drawn one after the other, a window or a slab is usually one
            if (select.kind !== 'wall') {
                setTool('select');
            }
        }
    };
    const changePlan = (pick: OwnPick, patch: Parameters<typeof changeOwn>[2]): void =>
        props.onOwnPlan(changeOwn(settings.ownPlan, pick, patch));
    const removeFromPlan = (pick: OwnPick): void => {
        // the zones and sensors that named a window of it keep their entry: it shows as "no longer in the plan"
        props.onOwnPlan(removeOwn(settings.ownPlan, pick));
        setSelection(undefined);
    };

    const sourceBar = (
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <ToggleButtonGroup
                size="small"
                exclusive
                value={source.kind}
                onChange={(_e, kind: PlanSource['kind'] | null) => kind && props.onSource({ ...source, kind })}
            >
                <ToggleButton
                    value="home3d"
                    data-testid="source-kind-home3d"
                >
                    {t('sourceKindHome3d')}
                </ToggleButton>
                <ToggleButton
                    value="own"
                    data-testid="source-kind-own"
                >
                    {t('sourceKindOwn')}
                </ToggleButton>
            </ToggleButtonGroup>
            {own ? (
                <>
                    <NumberInput
                        label={t('ownNorth')}
                        value={settings.ownPlan.north}
                        unit="°"
                        min={-360}
                        max={360}
                        lang={lang}
                        width={230}
                        testId="own-north"
                        onCommit={v => v !== null && props.onOwnPlan({ ...settings.ownPlan, north: v })}
                    />
                    <NumberInput
                        label={t('ownHeight')}
                        value={settings.ownPlan.height}
                        unit="m"
                        min={0.5}
                        max={100}
                        lang={lang}
                        width={150}
                        testId="own-height"
                        onCommit={v => v !== null && props.onOwnPlan({ ...settings.ownPlan, height: v })}
                    />
                </>
            ) : (
                <>
                    <Choice
                        label={t('sourceInstance')}
                        value={source.instance}
                        options={props.instances.map(i => ({ value: i, label: i }))}
                        onChange={instance => props.onSource({ ...source, instance, project: '', plan: '' })}
                        testId="source-instance"
                    />
                    <Choice
                        label={t('sourceProject')}
                        value={source.project}
                        options={props.projects.map(p => ({ value: p, label: p }))}
                        onChange={project => props.onSource({ ...source, project, plan: '' })}
                        testId="source-project"
                        disabled={!source.instance}
                    />
                    <Choice
                        label={t('sourcePlan')}
                        value={props.plans.some(p => p.id === source.plan) ? source.plan : (props.plans[0]?.id ?? '')}
                        options={props.plans.map(p => ({ value: p.id, label: p.name }))}
                        onChange={plan => props.onSource({ ...source, plan })}
                        testId="source-plan"
                        disabled={!props.plans.length}
                    />
                    <Tooltip title={t('sourceReload')}>
                        <IconButton
                            size="small"
                            onClick={props.onReload}
                            data-testid="source-reload"
                        >
                            <Refresh />
                        </IconButton>
                    </Tooltip>
                    {props.loading && <CircularProgress size={22} />}
                </>
            )}
        </Box>
    );

    if (!scene) {
        return (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {sourceBar}
                {!props.loading && (
                    <Alert
                        severity={props.error ? 'error' : 'info'}
                        data-testid="source-hint"
                    >
                        {props.error ??
                            t(
                                !props.instances.length
                                    ? 'sourceNoInstance'
                                    : !source.instance
                                      ? 'sourceChooseInstance'
                                      : !props.projects.length
                                        ? 'sourceNoProject'
                                        : 'sourceChooseProject',
                            )}
                    </Alert>
                )}
            </Box>
        );
    }

    const shownSelect = (key: 'roof' | 'ceilings'): React.JSX.Element => (
        <Choice
            label={t(key === 'roof' ? 'showRoof' : 'showCeilings')}
            value={show[key]}
            // the roof has a tick of its own to take it away
            options={(key === 'roof' ? ['solid', 'glass'] : ['solid', 'glass', 'hidden']).map(v => ({
                value: v,
                label: t(`shown_${v}`),
            }))}
            disabled={key === 'roof' && !roofOn}
            onChange={v => setShow({ ...show, [key]: v as Shown })}
            testId={`show-${key}`}
        />
    );
    const check = (key: 'furniture' | 'rays' | 'patches', label: string): React.JSX.Element => (
        <FormControlLabel
            control={
                <Checkbox
                    size="small"
                    checked={show[key]}
                    onChange={e => setShow({ ...show, [key]: e.target.checked })}
                    slotProps={{ input: { 'data-testid': `show-${key}` } as object }}
                />
            }
            label={label}
        />
    );

    const tools: Tool[] = own
        ? ['select', 'wall', 'window', 'slab', 'zone', 'mirror', 'obstacle']
        : ['select', 'zone', 'mirror', 'obstacle'];
    const chosenZone = selection?.kind === 'zone' ? stored.find(z => z.id === selection.id) : undefined;
    const chosenMirror = selection?.kind === 'mirror' ? storedMirrors.find(m => m.id === selection.id) : undefined;
    const chosenObstacle =
        selection?.kind === 'obstacle' ? storedObstacles.find(o => o.id === selection.id) : undefined;
    const ownPlan = settings.ownPlan;
    const chosenWall = own && selection?.kind === 'wall' ? ownPlan.walls.find(w => w.id === selection.id) : undefined;
    const chosenWindow =
        own && selection?.kind === 'window' ? ownPlan.windows.find(w => w.id === selection.id) : undefined;
    const chosenSlab = own && selection?.kind === 'slab' ? ownPlan.slabs.find(s => s.id === selection.id) : undefined;
    const formTitle = chosenZone
        ? chosenZone.name
        : chosenMirror
          ? chosenMirror.name
          : chosenObstacle
            ? chosenObstacle.name
            : chosenWall
              ? t('tool_wall')
              : chosenWindow
                ? chosenWindow.name
                : chosenSlab
                  ? chosenSlab.name
                  : t('zoneNone');

    return (
        <Box
            sx={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%' }}
            data-testid="shading-editor"
        >
            {sourceBar}
            {props.error && <Alert severity="error">{props.error}</Alert>}
            {scene.warnings.length > 0 && (
                <Alert
                    severity="warning"
                    data-testid="scene-warnings"
                >
                    {t('sceneWarnings')}
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {scene.warnings.map((w, i) => (
                            <li key={i}>{w}</li>
                        ))}
                    </ul>
                </Alert>
            )}

            <Paper
                variant="outlined"
                sx={{ p: 1.5, display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center' }}
                data-testid="sun-bar"
            >
                <ToggleButtonGroup
                    size="small"
                    exclusive
                    value={mode}
                    onChange={(_e, v: 'now' | 'pick' | null) => {
                        if (v === 'pick') {
                            goTo(shownDay, shownMinutes);
                        } else if (v) {
                            setMode(v);
                            setPlaying(false);
                            setNoClock(false);
                        }
                    }}
                >
                    <ToggleButton
                        value="now"
                        data-testid="sun-now"
                    >
                        {t('sunNow')}
                    </ToggleButton>
                    <ToggleButton
                        value="pick"
                        data-testid="sun-pick"
                    >
                        {t('sunPick')}
                    </ToggleButton>
                </ToggleButtonGroup>
                <TextField
                    variant="standard"
                    size="small"
                    type="date"
                    label={t('sunDay')}
                    sx={{ colorScheme: props.dark ? 'dark' : 'light' }}
                    value={shownDay}
                    onChange={e => goTo(e.target.value, shownMinutes)}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': 'sun-day' } }}
                />
                <TextField
                    variant="standard"
                    size="small"
                    type="time"
                    label={t('sunTime')}
                    sx={{ colorScheme: props.dark ? 'dark' : 'light' }}
                    value={noClock ? '' : clockText(shownMinutes)}
                    onChange={e => {
                        const at = clockMinutes(e.target.value);
                        setNoClock(at === undefined);
                        if (at !== undefined) {
                            setPlaying(false);
                            goTo(shownDay, at);
                        }
                    }}
                    onBlur={() => setNoClock(false)}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': 'sun-time' } }}
                />
                <IconButton
                    size="small"
                    onClick={() => {
                        goTo(shownDay, shownMinutes);
                        setPlaying(!playing);
                    }}
                    data-testid="sun-play"
                >
                    {playing ? <Pause /> : <PlayArrow />}
                </IconButton>
                <Slider
                    sx={{ width: 260 }}
                    min={0}
                    max={1439}
                    step={5}
                    value={shownMinutes}
                    onChange={(_e, v) => goTo(shownDay, v)}
                    valueLabelDisplay="auto"
                    valueLabelFormat={clockText}
                    data-testid="sun-minutes"
                />
                <Typography
                    variant="body2"
                    data-testid="sun-text"
                >
                    {timeText}
                    {sun &&
                        ` · ${t('sunAzimuth')} ${formatNumber(sun.azimuth, lang, 1)}° · ${t('sunElevation')} ${formatNumber(sun.elevation, lang, 1)}°`}
                </Typography>
                {!props.position ? (
                    <Alert
                        severity="warning"
                        sx={{ py: 0 }}
                        data-testid="sun-no-position"
                    >
                        {t('sunNoPosition')}
                    </Alert>
                ) : !up ? (
                    <Typography
                        variant="body2"
                        color="text.secondary"
                    >
                        {t('sunDown')}
                    </Typography>
                ) : (
                    !counts && (
                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            {t('sunTooLow', { min: formatNumber(settings.minElevation, lang, 1) })}
                        </Typography>
                    )
                )}
                <Tooltip
                    title={t('spotlightHelp')}
                    placement="top"
                >
                    <FormControlLabel
                        sx={{ ml: 'auto', mr: 0 }}
                        control={
                            <Switch
                                size="small"
                                checked={spotlight}
                                onChange={e => setSpotlight(e.target.checked)}
                                slotProps={{ input: { 'data-testid': 'spotlight' } as object }}
                            />
                        }
                        label={t('spotlight')}
                    />
                </Tooltip>
            </Paper>

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2 }}>
                <Paper
                    variant="outlined"
                    sx={{ overflow: 'hidden' }}
                >
                    <Box sx={{ p: 1, display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                        {floors.length > 1 && (
                            <ToggleButtonGroup
                                size="small"
                                exclusive
                                value={floorId}
                                onChange={(_e, v: string | null) => v && setFloor(v)}
                            >
                                {floors.map(f => (
                                    <ToggleButton
                                        key={f.id}
                                        value={f.id}
                                        data-testid={`floor-${f.id}`}
                                    >
                                        {floorName(f.id)}
                                    </ToggleButton>
                                ))}
                            </ToggleButtonGroup>
                        )}
                        <Box sx={{ flex: 1 }} />
                        <ToggleButtonGroup
                            size="small"
                            exclusive
                            color="primary"
                            value={tool}
                            onChange={(_e, v: Tool | null) => setTool(v ?? 'select')}
                        >
                            {tools.map(v => (
                                <ToggleButton
                                    key={v}
                                    value={v}
                                    data-testid={`tool-${v}`}
                                >
                                    {t(`tool_${v}`)}
                                </ToggleButton>
                            ))}
                        </ToggleButtonGroup>
                        <Tooltip title={t('planFit')}>
                            <IconButton
                                size="small"
                                onClick={() => setFit(fit + 1)}
                            >
                                <FitScreen />
                            </IconButton>
                        </Tooltip>
                    </Box>
                    <PlanView
                        scene={scene}
                        floor={floorId}
                        zones={zones}
                        ownMirrors={ownMirrors}
                        obstacles={obstacles}
                        sensors={planSensors}
                        plan={plan}
                        tool={tool}
                        selection={selection}
                        hotZones={hotZones}
                        litZones={litZones}
                        hotWindows={hotWindows}
                        mirrors={mirrorSet}
                        sun={sun}
                        patches={show.patches ? patches?.byFloor[floorId] : undefined}
                        mirrorPatches={show.patches ? patches?.mirrored[floorId] : undefined}
                        litWindows={litWindows}
                        furniture={show.furniture}
                        spotlight={spotlight}
                        doorsOpen={settings.doorsOpen}
                        dark={props.dark}
                        height={VIEW_HEIGHT}
                        fit={fit}
                        viewKey={viewKey}
                        t={t}
                        onSelect={setSelection}
                        onZone={(zone, done) => {
                            setDraggedZone(done ? undefined : zone);
                            if (done) {
                                changeZoneById(zone.id, zone);
                            }
                        }}
                        onMirror={(mirror, done) => {
                            setDraggedMirror(done ? undefined : mirror);
                            if (done) {
                                changeMirror(mirror.id, mirror);
                            }
                        }}
                        onObstacle={(obstacle, done) => {
                            setDraggedObstacle(done ? undefined : obstacle);
                            if (done) {
                                changeObstacle(obstacle.id, obstacle);
                            }
                        }}
                        onSensor={(index, place, done) => {
                            setDraggedSensor(done ? undefined : { index, place });
                            if (done) {
                                props.onLightSensor(index, place);
                            }
                        }}
                        onPlan={onPlan}
                        onCreateZone={createZone}
                        onCreateObstacle={createObstacle}
                        onCreateMirror={createMirror}
                    />
                    <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ p: 1, display: 'block' }}
                        data-testid="plan-help"
                    >
                        {t(`planHelp_${tool}`)}
                    </Typography>
                </Paper>
                <Paper
                    variant="outlined"
                    sx={{ overflow: 'hidden' }}
                >
                    <Box sx={{ p: 1, display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        {shownSelect('roof')}
                        {shownSelect('ceilings')}
                        {check('furniture', t('showFurniture'))}
                        {check('patches', t('showPatches'))}
                        {check('rays', t('showRays'))}
                    </Box>
                    <Box sx={{ position: 'relative' }}>
                        <SceneView
                            scene={scene}
                            zones={zones}
                            results={results}
                            patches={patches}
                            litWindows={litWindows}
                            selected={selection?.kind === 'zone' ? selection.id : undefined}
                            hotZones={hotZones}
                            hotWindows={hotWindows}
                            mirrors={mirrorList}
                            viewKey={`${viewKey}|${fit}`}
                            toSun={toSun}
                            show={sceneShow}
                            spotlight={spotlight}
                            doorsOpen={settings.doorsOpen}
                            dark={props.dark}
                            height={VIEW_HEIGHT}
                            noWebgl={t('sceneNoWebgl')}
                        />
                        <Typography
                            variant="body2"
                            sx={{
                                position: 'absolute',
                                top: 8,
                                left: 8,
                                px: 1,
                                py: 0.25,
                                borderRadius: 1,
                                bgcolor: 'background.paper',
                                opacity: 0.85,
                                // the view below is turned with the mouse
                                pointerEvents: 'none',
                            }}
                            data-testid="scene-time"
                        >
                            {mode === 'now' && (
                                <Box
                                    component="span"
                                    sx={{ color: 'error.main', fontWeight: 'bold', mr: 1 }}
                                >
                                    {t('sunLive')}
                                </Box>
                            )}
                            {timeText}
                        </Typography>
                    </Box>
                    <Box sx={{ px: 1, display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                        {floors.length > 1 && (
                            <Typography
                                variant="caption"
                                color="text.secondary"
                            >
                                {t('showFloors')}
                            </Typography>
                        )}
                        {floors.length > 1 &&
                            floors.map(f => (
                                <FormControlLabel
                                    key={f.id}
                                    control={
                                        <Checkbox
                                            size="small"
                                            checked={!show.hiddenFloors.includes(f.id)}
                                            onChange={e =>
                                                setShow({
                                                    ...show,
                                                    hiddenFloors: e.target.checked
                                                        ? show.hiddenFloors.filter(id => id !== f.id)
                                                        : [...show.hiddenFloors, f.id],
                                                })
                                            }
                                        />
                                    }
                                    label={<Typography variant="body2">{floorName(f.id)}</Typography>}
                                />
                            ))}
                        <FormControlLabel
                            control={
                                <Checkbox
                                    size="small"
                                    checked={roofOn}
                                    onChange={e => setRoofOn(e.target.checked)}
                                    slotProps={{ input: { 'data-testid': 'show-roof-on' } as object }}
                                />
                            }
                            label={<Typography variant="body2">{t('showRoof')}</Typography>}
                        />
                    </Box>
                    <Box sx={{ px: 1, pb: 1, display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                        {(
                            [
                                [spotlight ? COLORS.patchStrong : COLORS.patch, 'legendPatch'],
                                [spotlight ? COLORS.patchMirrorStrong : COLORS.patchMirror, 'legendPatchMirror'],
                                [COLORS.lit, 'legendLit'],
                                [COLORS.litMirror, 'legendMirror'],
                                [COLORS.shaded, 'legendShaded'],
                                [COLORS.zoneHot, 'legendHot'],
                                [COLORS.arrow, 'legendArrow'],
                                [COLORS.windowHot, 'legendWindow'],
                            ] as const
                        ).map(([color, key]) => (
                            <Typography
                                key={key}
                                variant="caption"
                                color="text.secondary"
                                sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
                            >
                                {key === 'legendArrow' || key === 'legendWindow' ? (
                                    // the arrows at the windows
                                    <Box sx={{ color, fontWeight: 700, fontSize: '1rem', lineHeight: 1 }}>➜</Box>
                                ) : (
                                    <Box
                                        sx={{
                                            width: 10,
                                            height: 10,
                                            borderRadius: '50%',
                                            background: color,
                                            // the pale ones would get lost on the page
                                            border: '1px solid rgba(128, 128, 128, 0.5)',
                                        }}
                                    />
                                )}
                                {t(key)}
                            </Typography>
                        ))}
                    </Box>
                </Paper>
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2 }}>
                <Paper
                    variant="outlined"
                    sx={{ p: 1.5, overflowX: 'auto' }}
                >
                    <Typography variant="subtitle1">{t('zones')}</Typography>
                    {!stored.length ? (
                        <Typography
                            variant="body2"
                            color="text.secondary"
                            data-testid="zones-empty"
                        >
                            {t('zonesEmpty')}
                        </Typography>
                    ) : (
                        <Table
                            size="small"
                            data-testid="zone-list"
                        >
                            <TableHead>
                                <TableRow>
                                    <TableCell>{t('zone_name')}</TableCell>
                                    <TableCell>{t('zone_floor')}</TableCell>
                                    <TableCell align="right">{t('zoneLit')}</TableCell>
                                    <TableCell>{t('zoneThrough')}</TableCell>
                                    <TableCell>{t('zone_enabled')}</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {stored.map(z => {
                                    const r = results[z.id];
                                    const known = floors.some(f => f.id === z.floor);
                                    const through = r ? Object.keys(r.light.byWindow).sort() : [];
                                    return (
                                        <TableRow
                                            key={z.id}
                                            hover
                                            selected={selection?.kind === 'zone' && z.id === selection.id}
                                            onClick={() => {
                                                setSelection({ kind: 'zone', id: z.id });
                                                if (known) {
                                                    setFloor(z.floor);
                                                }
                                            }}
                                            sx={{ cursor: 'pointer' }}
                                            data-testid={`zone-row-${z.id}`}
                                        >
                                            <TableCell>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                    <Box
                                                        sx={{
                                                            width: 12,
                                                            height: 12,
                                                            flexShrink: 0,
                                                            background: !z.enabled
                                                                ? COLORS.zoneOff
                                                                : hotZones.has(z.id)
                                                                  ? COLORS.zoneHot
                                                                  : COLORS.zone,
                                                        }}
                                                    />
                                                    {z.name}
                                                </Box>
                                            </TableCell>
                                            <TableCell>
                                                {(known && floorName(z.floor)) || (
                                                    <Typography
                                                        variant="body2"
                                                        color="error"
                                                    >
                                                        {t('zoneFloorMissing')}
                                                    </Typography>
                                                )}
                                            </TableCell>
                                            <TableCell
                                                align="right"
                                                data-testid={`zone-share-${z.id}`}
                                            >
                                                {r && r.light.facing
                                                    ? `${formatNumber(litShare(r.light), lang, 0)} %${r.coarse ? ' ≈' : ''}`
                                                    : '–'}
                                            </TableCell>
                                            <TableCell data-testid={`zone-through-${z.id}`}>
                                                {through.map(key => {
                                                    const share = r.light.facing
                                                        ? (100 * r.light.byWindow[key]) / r.light.facing
                                                        : 0;
                                                    return (
                                                        <Typography
                                                            key={key}
                                                            variant="body2"
                                                            sx={{
                                                                fontWeight:
                                                                    counts && r.windows.includes(key) ? 700 : 400,
                                                            }}
                                                        >
                                                            {windowLabel(scene, key, t)}: {formatNumber(share, lang, 0)}{' '}
                                                            %
                                                        </Typography>
                                                    );
                                                })}
                                                {!!r && r.light.open > 0 && (
                                                    <Typography variant="body2">
                                                        {t('zoneOpenSky')}:{' '}
                                                        {formatNumber((100 * r.light.open) / r.light.facing, lang, 0)} %
                                                    </Typography>
                                                )}
                                            </TableCell>
                                            <TableCell onClick={e => e.stopPropagation()}>
                                                <Switch
                                                    size="small"
                                                    checked={z.enabled}
                                                    onChange={e => changeZoneById(z.id, { enabled: e.target.checked })}
                                                />
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    )}
                    {Object.values(results).some(r => r.coarse) && (
                        <Typography
                            variant="caption"
                            color="text.secondary"
                        >
                            {t('zoneCoarse')}
                        </Typography>
                    )}
                </Paper>
                <Paper
                    variant="outlined"
                    sx={{ p: 1.5 }}
                >
                    <Typography
                        variant="subtitle1"
                        sx={{ mb: 1 }}
                    >
                        {formTitle}
                    </Typography>
                    {chosenZone ? (
                        <ZoneForm
                            key={chosenZone.id}
                            zone={chosenZone}
                            scene={scene}
                            t={t}
                            lang={lang}
                            floorName={floorName}
                            onChange={patch => changeZoneById(chosenZone.id, patch)}
                            onDelete={() => {
                                props.onZones(stored.filter(z => z.id !== chosenZone.id));
                                setSelection(undefined);
                            }}
                            onDuplicate={() => {
                                const copied = duplicateZone(
                                    stored,
                                    chosenZone.id,
                                    freeName(stored, t('zoneNew')),
                                    readZone,
                                );
                                props.onZones(copied.zones);
                                setSelection(copied.id ? { kind: 'zone', id: copied.id } : undefined);
                            }}
                        />
                    ) : chosenMirror ? (
                        <MirrorForm
                            key={chosenMirror.id}
                            mirror={chosenMirror}
                            scene={scene}
                            t={t}
                            lang={lang}
                            floorName={floorName}
                            onChange={patch => changeMirror(chosenMirror.id, patch)}
                            onDelete={() => {
                                props.onOwnMirrors(storedMirrors.filter(m => m.id !== chosenMirror.id));
                                setSelection(undefined);
                            }}
                            onDuplicate={() => {
                                const copied = duplicateZone(
                                    storedMirrors,
                                    chosenMirror.id,
                                    freeName(storedMirrors, t('mirrorNew')),
                                    readMirror,
                                );
                                props.onOwnMirrors(copied.zones);
                                setSelection(copied.id ? { kind: 'mirror', id: copied.id } : undefined);
                            }}
                        />
                    ) : chosenObstacle ? (
                        <ObstacleForm
                            key={chosenObstacle.id}
                            obstacle={chosenObstacle}
                            scene={scene}
                            t={t}
                            lang={lang}
                            floorName={floorName}
                            onChange={patch => changeObstacle(chosenObstacle.id, patch)}
                            onDelete={() => {
                                props.onObstacles(storedObstacles.filter(o => o.id !== chosenObstacle.id));
                                setSelection(undefined);
                            }}
                            onDuplicate={() => {
                                const copied = duplicateZone(
                                    storedObstacles,
                                    chosenObstacle.id,
                                    freeName(storedObstacles, t('obstacleNew')),
                                    readObstacle,
                                );
                                props.onObstacles(copied.zones);
                                setSelection(copied.id ? { kind: 'obstacle', id: copied.id } : undefined);
                            }}
                        />
                    ) : chosenWall ? (
                        <WallForm
                            key={chosenWall.id}
                            wall={chosenWall}
                            plan={ownPlan}
                            t={t}
                            lang={lang}
                            onChange={patch => changePlan({ kind: 'wall', id: chosenWall.id }, patch)}
                            onDelete={() => removeFromPlan({ kind: 'wall', id: chosenWall.id })}
                        />
                    ) : chosenWindow ? (
                        <OwnWindowForm
                            key={chosenWindow.id}
                            window={chosenWindow}
                            t={t}
                            lang={lang}
                            onChange={patch => changePlan({ kind: 'window', id: chosenWindow.id }, patch)}
                            onDelete={() => removeFromPlan({ kind: 'window', id: chosenWindow.id })}
                        />
                    ) : chosenSlab ? (
                        <SlabForm
                            key={chosenSlab.id}
                            slab={chosenSlab}
                            t={t}
                            lang={lang}
                            onChange={patch => changePlan({ kind: 'slab', id: chosenSlab.id }, patch)}
                            onDelete={() => removeFromPlan({ kind: 'slab', id: chosenSlab.id })}
                        />
                    ) : (
                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            {t(own ? 'zoneNoneHelpOwn' : 'zoneNoneHelp')}
                        </Typography>
                    )}
                </Paper>
            </Box>

            <Paper
                variant="outlined"
                sx={{ p: 1.5, overflowX: 'auto' }}
                data-testid="obstacle-list"
            >
                <Typography variant="subtitle1">{t('obstacles')}</Typography>
                <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mb: 1 }}
                >
                    {t('obstaclesHelp')}
                </Typography>
                {storedObstacles.length > 0 && (
                    <Table size="small">
                        <TableHead>
                            <TableRow>
                                <TableCell>{t('zone_name')}</TableCell>
                                <TableCell>{t('zone_floor')}</TableCell>
                                <TableCell>{t('obstacleSize')}</TableCell>
                                <TableCell>{t('obstacleHeights')}</TableCell>
                                <TableCell>{t('obstacle_enabled')}</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {storedObstacles.map(o => {
                                const known = floors.some(f => f.id === o.floor);
                                return (
                                    <TableRow
                                        key={o.id}
                                        hover
                                        selected={o.id === chosenObstacle?.id}
                                        onClick={() => {
                                            setSelection({ kind: 'obstacle', id: o.id });
                                            if (known) {
                                                setFloor(o.floor);
                                            }
                                        }}
                                        sx={{ cursor: 'pointer' }}
                                        data-testid={`obstacle-row-${o.id}`}
                                    >
                                        <TableCell>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <Box
                                                    sx={{
                                                        width: 12,
                                                        height: 12,
                                                        flexShrink: 0,
                                                        background: o.enabled ? COLORS.obstacle : COLORS.zoneOff,
                                                    }}
                                                />
                                                {o.name}
                                            </Box>
                                        </TableCell>
                                        <TableCell>
                                            {known ? (
                                                floorName(o.floor)
                                            ) : (
                                                <Typography
                                                    variant="body2"
                                                    color="error"
                                                >
                                                    {t('zoneFloorMissing')}
                                                </Typography>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            {formatNumber(o.w, lang)} × {formatNumber(o.d, lang)} m
                                        </TableCell>
                                        <TableCell>
                                            {formatNumber(o.bottom, lang)} – {formatNumber(o.top, lang)} m
                                        </TableCell>
                                        <TableCell onClick={e => e.stopPropagation()}>
                                            <Switch
                                                size="small"
                                                checked={o.enabled}
                                                onChange={e => changeObstacle(o.id, { enabled: e.target.checked })}
                                            />
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}
            </Paper>

            <Paper
                variant="outlined"
                sx={{ p: 1.5, overflowX: 'auto' }}
                data-testid="mirror-list"
            >
                <Typography variant="subtitle1">{t('mirrors')}</Typography>
                <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mb: 1 }}
                >
                    {t('mirrorsOwnHelp')}
                </Typography>
                {storedMirrors.length > 0 && (
                    <Table
                        size="small"
                        sx={{ mb: 2 }}
                        data-testid="own-mirror-list"
                    >
                        <TableHead>
                            <TableRow>
                                <TableCell>{t('zone_name')}</TableCell>
                                <TableCell>{t('zone_floor')}</TableCell>
                                <TableCell>{t('mirrorSize')}</TableCell>
                                <TableCell>{t('mirror_rotation')}</TableCell>
                                <TableCell>{t('mirror_enabled')}</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {storedMirrors.map(m => {
                                const known = floors.some(f => f.id === m.floor);
                                return (
                                    <TableRow
                                        key={m.id}
                                        hover
                                        selected={m.id === chosenMirrorId}
                                        onClick={() => {
                                            setSelection({ kind: 'mirror', id: m.id });
                                            if (known) {
                                                setFloor(m.floor);
                                            }
                                        }}
                                        sx={{ cursor: 'pointer' }}
                                        data-testid={`own-mirror-row-${m.id}`}
                                    >
                                        <TableCell>{m.name}</TableCell>
                                        <TableCell>
                                            {known ? (
                                                floorName(m.floor)
                                            ) : (
                                                <Typography
                                                    variant="body2"
                                                    color="error"
                                                >
                                                    {t('zoneFloorMissing')}
                                                </Typography>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            {formatNumber(m.w, lang)} × {formatNumber(m.h, lang)} m
                                        </TableCell>
                                        <TableCell>{formatNumber(m.rotation, lang, 0)}°</TableCell>
                                        <TableCell onClick={e => e.stopPropagation()}>
                                            <Switch
                                                size="small"
                                                checked={m.enabled}
                                                onChange={e => changeMirror(m.id, { enabled: e.target.checked })}
                                            />
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}
                {!own && (
                    <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ mb: 1 }}
                    >
                        {t(scene.mirrors.length ? 'mirrorsHelp' : 'mirrorsEmpty')}
                    </Typography>
                )}
                {scene.mirrors.length > 0 && (
                    <Table size="small">
                        <TableHead>
                            <TableRow>
                                <TableCell>{t('mirror_enabled')}</TableCell>
                                <TableCell>{t('zone_name')}</TableCell>
                                <TableCell>{t('zone_floor')}</TableCell>
                                <TableCell>{t('mirrorSize')}</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {scene.mirrors.map(m => (
                                <TableRow key={m.key}>
                                    <TableCell>
                                        <Checkbox
                                            size="small"
                                            checked={homeMirrors.includes(m.key)}
                                            onChange={e =>
                                                props.onMirrors(
                                                    e.target.checked
                                                        ? [...homeMirrors.filter(k => k !== m.key), m.key]
                                                        : homeMirrors.filter(k => k !== m.key),
                                                )
                                            }
                                            slotProps={{ input: { 'data-testid': `mirror-${m.key}` } as object }}
                                        />
                                    </TableCell>
                                    <TableCell>{m.name}</TableCell>
                                    <TableCell>{floorName(m.floor)}</TableCell>
                                    <TableCell>
                                        {formatNumber(m.w, lang)} × {formatNumber(m.h, lang)} m
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </Paper>
        </Box>
    );
}
