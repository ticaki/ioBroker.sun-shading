import React from 'react';
import { Box } from '@mui/material';
import type { Obstacle } from '../../src/lib/obstacles';
import type { OwnPlan } from '../../src/lib/own-plan';
import type { Scene } from '../../src/lib/scene';
import type { SensorPlace } from '../../src/lib/sensor-light';
import type { MirrorSetting } from '../../src/lib/settings';
import { sunIsUp, type SunPosition } from '../../src/lib/sun';
import { zoneCorners, type Zone } from '../../src/lib/zones';
import { COLORS, type Selection, type Tool, type Translate } from './look';
import {
    addSlab,
    addWall,
    addWindow,
    hitWall,
    moveOwn,
    moveSlabPoint,
    moveWallEnd,
    pickOwn,
    slideWindow,
    snap,
    windowEnds,
    type OwnPick,
} from './own-edit';
import type { PatchPiece } from './patch-view';
import {
    alongSegment,
    paneEnds,
    paneNormal,
    rotationTowards,
    roundCm,
    boundsOf,
    boxFromDrag,
    boxRotationTowards,
    fitView,
    handlePoint,
    HANDLES,
    hitHandle,
    labelPoint,
    moveBox,
    panBy,
    pinchView,
    pointInBox,
    resizeBox,
    toScreen,
    toWorld,
    turnPoint,
    zoomAt,
    type Box as PlanBox,
    type Handle,
    type Point,
    type View,
} from './plan-geometry';

/** A light sensor that has a place: its row in the settings and whether the sun shines on it. */
export type PlanSensor = { index: number; name: string; place: SensorPlace; lit: boolean };

export interface PlanViewProps {
    scene: Scene;
    /** id of the floor that is shown */
    floor: string;
    zones: Zone[];
    /** the mirrors the user put in */
    ownMirrors: MirrorSetting[];
    /** the boxes the user put in that let no sun through */
    obstacles: Obstacle[];
    /** the light sensors outdoors, shown on every floor */
    sensors: PlanSensor[];
    /** the plan the user draws himself; undefined with a plan of home3d, which cannot be changed here */
    plan?: OwnPlan;
    tool: Tool;
    selection: Selection;
    /** ids of the zones that bring a blind down right now */
    hotZones: Set<string>;
    /** ids of the zones the sun lies on */
    litZones: Set<string>;
    /** keys of the windows whose blind comes down right now */
    hotWindows: Set<string>;
    /** keys of the mirrors of home3d that are followed */
    mirrors: Set<string>;
    sun?: SunPosition;
    /** the pieces of floor and wall of this floor the sun lies on */
    patches?: readonly PatchPiece[];
    /** the pieces of this floor a mirror throws the sun onto */
    mirrorPatches?: readonly PatchPiece[];
    /** keys of the windows the sun comes through */
    litWindows: Set<string>;
    furniture: boolean;
    /** walls and furniture pale, so that the light stands out */
    spotlight: boolean;
    /** doors between rooms count as open: their leaves are not drawn */
    doorsOpen: boolean;
    dark: boolean;
    height: number;
    /** counts up to show the whole floor again */
    fit: number;
    /** changes when another plan is shown; changes of the same plan keep zoom and pan */
    viewKey: string;
    t: Translate;
    onSelect: (selection: Selection) => void;
    /** a zone that is moved or sized; `done` when the mouse lets go */
    onZone: (zone: Zone, done: boolean) => void;
    onMirror: (mirror: MirrorSetting, done: boolean) => void;
    onObstacle: (obstacle: Obstacle, done: boolean) => void;
    onSensor: (index: number, place: SensorPlace, done: boolean) => void;
    /** the own plan while something of it is moved (`done` false), and when it has changed for good */
    onPlan: (plan: OwnPlan, done: boolean, select?: OwnPick) => void;
    onCreateZone: (box: PlanBox) => void;
    onCreateObstacle: (box: PlanBox) => void;
    onCreateMirror: (at: Point) => void;
}

/** What is moved, sized and turned as a box in the plan. */
type Boxed = Zone | Obstacle;
const isZone = (box: Boxed): box is Zone => 'windows' in box;

type Drag =
    | { kind: 'pan'; last: Point; moved: boolean }
    | { kind: 'draw'; what: 'zone' | 'obstacle'; from: Point; to: Point }
    | { kind: 'wall'; from: Point; to: Point }
    | { kind: 'move'; zone: Boxed; from: Point; now: Boxed }
    | { kind: 'size'; zone: Boxed; handle: Handle; now: Boxed }
    | { kind: 'turn'; zone: Boxed; now: Boxed }
    | { kind: 'mirror'; mirror: MirrorSetting; from: Point | null; now: MirrorSetting }
    | { kind: 'sensor'; index: number; place: SensorPlace; from: Point; now: SensorPlace }
    | {
          kind: 'own';
          plan: OwnPlan;
          from: Point;
          now: OwnPlan;
          what: { pick: OwnPick } | { end: 'a' | 'b'; id: string } | { corner: number; id: string };
      };

/** Pixels around a handle that still take it. */
const REACH = 9;
/** Pixels between a mirror, or the upper side of a zone, and the handle that turns it. */
const TURN = 30;

const path = (view: View, points: readonly Point[]): string =>
    points
        .map(p =>
            toScreen(view, p)
                .map(v => v.toFixed(1))
                .join(','),
        )
        .join(' ');

/** The floor plan of one floor with the zones on it, which can be drawn, moved and sized with the mouse. */
export default function PlanView(props: PlanViewProps): React.JSX.Element {
    const { scene, floor, zones, dark, t, plan, tool, selection } = props;
    const drawing = tool !== 'select';
    const frame = React.useRef<HTMLDivElement>(null);
    const [width, setWidth] = React.useState(600);
    const [measured, setMeasured] = React.useState(false);
    const [view, setView] = React.useState<View>({ x: 0, z: 0, scale: 40 });
    const [drag, setDrag] = React.useState<Drag | null>(null);
    /** corners of the slab that is being drawn, and where the mouse is */
    const [corners, setCorners] = React.useState<Point[]>([]);
    const [hover, setHover] = React.useState<Point | null>(null);
    /** the fingers on the plan, by the id of their pointer */
    const fingers = React.useRef(new Map<number, Point>());
    /** two fingers zoom: nothing is drawn or moved until all of them are lifted */
    const pinching = React.useRef(false);
    /** a finger that will put something in when it is lifted; it could still become a zoom with two fingers */
    const tap = React.useRef(false);
    const viewNow = React.useRef(view);
    viewNow.current = view;

    const walls = React.useMemo(() => scene.prisms.filter(p => p.kind === 'wall' && p.floor === floor), [scene, floor]);
    const outdoor = React.useMemo(
        () =>
            scene.prisms.filter(
                p => (p.kind === 'balcony' || p.kind === 'hedge' || p.kind === 'slab') && p.floor === floor,
            ),
        [scene, floor],
    );
    const rooms = scene.floors.find(f => f.id === floor)?.rooms ?? [];
    // the light on the floor as one shape in metres; zoom and pan only move it
    const shape = (pieces: readonly PatchPiece[] | undefined): string =>
        (pieces ?? []).map(piece => `M${piece.map(p => `${p[0].toFixed(3)} ${p[2].toFixed(3)}`).join('L')}z`).join('');
    const patchPath = React.useMemo(() => shape(props.patches), [props.patches]);
    const mirrorPath = React.useMemo(() => shape(props.mirrorPatches), [props.mirrorPatches]);
    const top = scene.floors[scene.floors.length - 1]?.id === floor;

    React.useEffect(() => {
        const el = frame.current;
        if (!el) {
            return undefined;
        }
        const observer = new ResizeObserver(() => setWidth(el.clientWidth || 600));
        observer.observe(el);
        setWidth(el.clientWidth || 600);
        setMeasured(true);
        return () => observer.disconnect();
    }, []);

    // the whole floor, when another one is chosen or another plan is shown
    React.useEffect(() => {
        const bounds = boundsOf([
            ...walls.flatMap(w => w.footprint),
            ...outdoor.flatMap(w => w.footprint),
            ...rooms.flatMap(r => r.points),
            ...props.sensors.map((s): Point => [s.place.x, s.place.z]),
        ]);
        // an empty sheet: a few metres around the origin
        setView(fitView(bounds ?? [-6, -4, 6, 4], width, props.height));
        // what is drawn is left out on purpose: drawing and resizing the page shall not undo zoom and pan
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.viewKey, floor, props.fit, props.height, measured]);

    // another tool, or Escape, drops a slab that is not closed yet
    React.useEffect(() => {
        const drop = (): void => {
            setCorners([]);
            setHover(null);
        };
        if (tool !== 'slab') {
            drop();
            return undefined;
        }
        const onKey = (e: KeyboardEvent): void => {
            if (e.key === 'Escape') {
                drop();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [tool]);

    // React listens passively to the wheel, the page would scroll along
    React.useEffect(() => {
        const el = frame.current;
        if (!el) {
            return undefined;
        }
        const onWheel = (e: WheelEvent): void => {
            e.preventDefault();
            const rect = el.getBoundingClientRect();
            setView(v => zoomAt(v, [e.clientX - rect.left, e.clientY - rect.top], Math.exp(-e.deltaY * 0.0015)));
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, []);

    const mouse = (e: React.PointerEvent): Point => {
        const rect = frame.current?.getBoundingClientRect();
        return [e.clientX - (rect?.left ?? 0), e.clientY - (rect?.top ?? 0)];
    };
    const here = zones.filter(z => z.floor === floor);
    const mirrorsHere = props.ownMirrors.filter(m => m.floor === floor);
    const reach = REACH / view.scale;
    const chosenZone = selection?.kind === 'zone' ? here.find(z => z.id === selection.id) : undefined;
    const obstaclesHere = props.obstacles.filter(o => o.floor === floor);
    const chosenObstacle = selection?.kind === 'obstacle' ? obstaclesHere.find(o => o.id === selection.id) : undefined;
    /** the zone or the obstacle that is chosen: both are boxes with the same handles */
    const chosenBox: Boxed | undefined = chosenZone ?? chosenObstacle;
    const moved = (box: Boxed, done: boolean): void =>
        isZone(box) ? props.onZone(box, done) : props.onObstacle(box, done);
    const chosenMirror = selection?.kind === 'mirror' ? mirrorsHere.find(m => m.id === selection.id) : undefined;
    const chosenWall = plan && selection?.kind === 'wall' ? plan.walls.find(w => w.id === selection.id) : undefined;
    const chosenSlab = plan && selection?.kind === 'slab' ? plan.slabs.find(x => x.id === selection.id) : undefined;
    const chosenWindow =
        plan && selection?.kind === 'window' ? plan.windows.find(w => w.id === selection.id) : undefined;
    const turnHandle = (m: MirrorSetting): Point => {
        const [nx, nz] = paneNormal(m);
        return [m.x + (nx * TURN) / view.scale, m.z + (nz * TURN) / view.scale];
    };
    const near = (a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= reach;

    const closeSlab = (points: Point[]): void => {
        setCorners([]);
        setHover(null);
        if (plan) {
            const added = addSlab(plan, points);
            if (added.id) {
                props.onPlan(added.plan, true, { kind: 'slab', id: added.id });
            }
        }
    };

    /** Drops what is being dragged: what was moved goes back to where it was. */
    const cancelDrag = (): void => {
        setDrag(null);
        if (!drag || drag.kind === 'pan' || drag.kind === 'draw' || drag.kind === 'wall') {
            return;
        }
        if (drag.kind === 'mirror') {
            if (drag.now !== drag.mirror) {
                props.onMirror(drag.mirror, true);
            }
        } else if (drag.kind === 'sensor') {
            if (drag.now !== drag.place) {
                props.onSensor(drag.index, drag.place, true);
            }
        } else if (drag.kind === 'own') {
            if (drag.now !== drag.plan) {
                props.onPlan(drag.plan, true);
            }
        } else if (drag.now !== drag.zone) {
            moved(drag.zone, true);
        }
    };

    /** The tools that put something in with one click. */
    const place = (p: Point): void => {
        if (tool === 'mirror') {
            props.onCreateMirror([roundCm(p[0]), roundCm(p[1])]);
            return;
        }
        if (plan && tool === 'window') {
            const hit = hitWall(plan, p, reach);
            const added = hit && addWindow(plan, hit.wall.id, hit.s);
            if (added?.id) {
                props.onPlan(added.plan, true, { kind: 'window', id: added.id });
            }
            return;
        }
        if (plan && tool === 'slab') {
            const corner = snap(plan, p, reach);
            if (corners.length >= 3 && near(corners[0], p)) {
                closeSlab(corners);
            } else if (!corners.length || !near(corners[corners.length - 1], corner)) {
                setCorners([...corners, corner]);
            }
        }
    };

    const onPointerDown = (e: React.PointerEvent): void => {
        if (e.button !== 0) {
            return;
        }
        const s = mouse(e);
        const p = toWorld(view, s);
        e.currentTarget.setPointerCapture(e.pointerId);
        if (e.pointerType === 'touch') {
            // the first finger of a new touch: nothing of an earlier one is left
            if (e.isPrimary) {
                fingers.current.clear();
                pinching.current = false;
            }
            fingers.current.set(e.pointerId, s);
            if (fingers.current.size > 1) {
                pinching.current = true;
                tap.current = false;
                setHover(null);
                cancelDrag();
                return;
            }
        }
        if (tool === 'zone' || tool === 'obstacle') {
            setDrag({ kind: 'draw', what: tool, from: p, to: p });
            return;
        }
        if (plan && tool === 'wall') {
            const from = snap(plan, p, reach);
            setDrag({ kind: 'wall', from, to: from });
            return;
        }
        if (drawing) {
            if (e.pointerType === 'touch') {
                tap.current = true;
            } else {
                place(p);
            }
            return;
        }
        // what is chosen first: its handles lie over everything else
        const handle = chosenBox && hitHandle(chosenBox, p, reach);
        if (chosenBox && handle) {
            setDrag({ kind: 'size', zone: chosenBox, handle, now: chosenBox });
            return;
        }
        if (chosenBox && near(turnPoint(chosenBox, TURN / view.scale), p)) {
            setDrag({ kind: 'turn', zone: chosenBox, now: chosenBox });
            return;
        }
        if (chosenMirror && near(turnHandle(chosenMirror), p)) {
            setDrag({ kind: 'mirror', mirror: chosenMirror, from: null, now: chosenMirror });
            return;
        }
        if (plan && chosenWall) {
            const end = near(chosenWall.a, p) ? 'a' : near(chosenWall.b, p) ? 'b' : undefined;
            if (end) {
                setDrag({ kind: 'own', plan, from: p, now: plan, what: { end, id: chosenWall.id } });
                return;
            }
        }
        if (plan && chosenSlab) {
            const corner = chosenSlab.points.findIndex(q => near(q, p));
            if (corner >= 0) {
                setDrag({ kind: 'own', plan, from: p, now: plan, what: { corner, id: chosenSlab.id } });
                return;
            }
        }
        const sensor = props.sensors.find(x => near([x.place.x, x.place.z], p));
        if (sensor) {
            setDrag({ kind: 'sensor', index: sensor.index, place: sensor.place, from: p, now: sensor.place });
            return;
        }
        const mirror = mirrorsHere.find(m => alongSegment(...paneEnds(m), p).distance <= reach);
        if (mirror) {
            props.onSelect({ kind: 'mirror', id: mirror.id });
            setDrag({ kind: 'mirror', mirror, from: p, now: mirror });
            return;
        }
        // the smallest one under the mouse: a zone inside another one, or on an obstacle, can still be taken
        const hit = [...here, ...obstaclesHere]
            .filter((z: Boxed) => pointInBox(z, p))
            .sort((a, b) => a.w * a.d - b.w * b.d)[0];
        if (hit) {
            props.onSelect({ kind: isZone(hit) ? 'zone' : 'obstacle', id: hit.id });
            setDrag({ kind: 'move', zone: hit, from: p, now: hit });
            return;
        }
        const pick = plan && pickOwn(plan, p, reach);
        if (plan && pick) {
            props.onSelect(pick);
            setDrag({ kind: 'own', plan, from: p, now: plan, what: { pick } });
            return;
        }
        setDrag({ kind: 'pan', last: s, moved: false });
    };

    const onPointerMove = (e: React.PointerEvent): void => {
        const s = mouse(e);
        const p = toWorld(view, s);
        if (fingers.current.has(e.pointerId)) {
            const before = [...fingers.current.values()];
            fingers.current.set(e.pointerId, s);
            if (pinching.current) {
                const after = [...fingers.current.values()];
                if (after.length === 2) {
                    setView(v => pinchView(v, [before[0], before[1]], [after[0], after[1]]));
                }
                return;
            }
        }
        if (plan && tool === 'slab' && corners.length) {
            setHover(snap(plan, p, reach));
        }
        if (!drag) {
            return;
        }
        if (drag.kind === 'pan') {
            const [dx, dy] = [s[0] - drag.last[0], s[1] - drag.last[1]];
            if (drag.moved || Math.hypot(dx, dy) > 3) {
                setView(v => panBy(v, dx, dy));
                setDrag({ kind: 'pan', last: s, moved: true });
            }
        } else if (drag.kind === 'draw') {
            setDrag({ ...drag, to: p });
        } else if (drag.kind === 'wall') {
            setDrag({ ...drag, to: plan ? snap(plan, p, reach) : p });
        } else if (drag.kind === 'mirror') {
            const now = drag.from
                ? {
                      ...drag.mirror,
                      x: roundCm(drag.mirror.x + p[0] - drag.from[0]),
                      z: roundCm(drag.mirror.z + p[1] - drag.from[1]),
                  }
                : { ...drag.mirror, rotation: rotationTowards(drag.mirror, p) };
            setDrag({ ...drag, now });
            props.onMirror(now, false);
        } else if (drag.kind === 'sensor') {
            const now = {
                ...drag.place,
                x: roundCm(drag.place.x + p[0] - drag.from[0]),
                z: roundCm(drag.place.z + p[1] - drag.from[1]),
            };
            setDrag({ ...drag, now });
            props.onSensor(drag.index, now, false);
        } else if (drag.kind === 'own') {
            const { what } = drag;
            let now: OwnPlan;
            if ('end' in what) {
                now = moveWallEnd(drag.plan, what.id, what.end, snap(drag.plan, p, reach, what.id));
            } else if ('corner' in what) {
                now = moveSlabPoint(drag.plan, what.id, what.corner, snap(drag.plan, p, reach));
            } else if (what.pick.kind === 'window') {
                now = slideWindow(drag.plan, what.pick.id, p);
            } else {
                now = moveOwn(drag.plan, what.pick, p[0] - drag.from[0], p[1] - drag.from[1]);
            }
            setDrag({ ...drag, now });
            props.onPlan(now, false);
        } else if (drag.kind === 'turn') {
            const now = { ...drag.zone, rotation: boxRotationTowards(drag.zone, p) };
            setDrag({ ...drag, now });
            moved(now, false);
        } else {
            const box = drag.kind === 'move' ? moveBox(drag.zone, drag.from, p) : resizeBox(drag.zone, drag.handle, p);
            const now = { ...drag.zone, ...box };
            setDrag({ ...drag, now });
            moved(now, false);
        }
    };

    /** A finger is lifted or taken away by the browser; true when it belonged to a zoom with two fingers. */
    const liftFinger = (e: React.PointerEvent): boolean => {
        fingers.current.delete(e.pointerId);
        const pinched = pinching.current;
        if (!fingers.current.size) {
            pinching.current = false;
        }
        return pinched;
    };

    const onPointerCancel = (e: React.PointerEvent): void => {
        tap.current = false;
        if (!liftFinger(e)) {
            cancelDrag();
        }
    };

    const onPointerUp = (e: React.PointerEvent): void => {
        if (liftFinger(e)) {
            return;
        }
        if (tap.current) {
            tap.current = false;
            place(toWorld(view, mouse(e)));
            return;
        }
        if (!drag) {
            return;
        }
        setDrag(null);
        if (drag.kind === 'pan') {
            if (!drag.moved) {
                props.onSelect(undefined);
            }
        } else if (drag.kind === 'draw') {
            const box = boxFromDrag(drag.from, drag.to);
            if (box && drag.what === 'zone') {
                props.onCreateZone(box);
            } else if (box) {
                props.onCreateObstacle(box);
            }
        } else if (drag.kind === 'wall') {
            const added = plan && addWall(plan, drag.from, drag.to);
            if (added?.id) {
                props.onPlan(added.plan, true, { kind: 'wall', id: added.id });
            }
        } else if (drag.kind === 'mirror') {
            props.onMirror(drag.now, true);
        } else if (drag.kind === 'sensor') {
            if (drag.now !== drag.place) {
                props.onSensor(drag.index, drag.now, true);
            }
        } else if (drag.kind === 'own') {
            props.onPlan(drag.now, true);
        } else {
            moved(drag.now, true);
        }
    };

    const ink = dark ? '#e0e0e0' : '#333';
    const paper = dark ? '#1e1e1e' : '#fafafa';
    const roomFill = dark ? '#2c2c2c' : '#ffffff';
    const { spotlight } = props;
    const wallFill = spotlight ? (dark ? '#5f676d' : '#b4bbc1') : dark ? COLORS.wallDark : '#555';
    const north = (scene.north * Math.PI) / 180;
    const compass = { x: width - 44, y: 44, r: 26 };
    const sunAngle = props.sun && sunIsUp(props.sun) ? ((scene.north + props.sun.azimuth) * Math.PI) / 180 : null;
    const drawn = drag?.kind === 'draw' ? boxFromDrag(drag.from, drag.to, 0) : null;
    const chosenEnds = plan && chosenWindow ? windowEnds(plan, chosenWindow) : null;
    const line = (a: Point, b: Point): { x1: number; y1: number; x2: number; y2: number } => {
        const [x1, y1] = toScreen(view, a);
        const [x2, y2] = toScreen(view, b);
        return { x1, y1, x2, y2 };
    };
    const dot = (p: Point, key: string, name: string): React.JSX.Element => {
        const [x, y] = toScreen(view, p);
        return (
            <circle
                key={key}
                cx={x}
                cy={y}
                r={5}
                fill={paper}
                stroke={COLORS.select}
                strokeWidth={2}
                data-handle={name}
                style={{ cursor: 'pointer' }}
            />
        );
    };

    /** The handles of the box that is chosen: eight to size it and a round one to turn it. */
    const boxHandles = (z: Boxed, color: string): React.JSX.Element => (
        <>
            {HANDLES.map(h => {
                const [hx, hy] = toScreen(view, handlePoint(z, h));
                return (
                    <rect
                        key={h.join()}
                        x={hx - 4}
                        y={hy - 4}
                        width={8}
                        height={8}
                        fill={paper}
                        stroke={color}
                        strokeWidth={1.5}
                        data-handle={h.join()}
                        style={{ cursor: 'pointer' }}
                    />
                );
            })}
            <line
                {...line(handlePoint(z, [0, -1]), turnPoint(z, TURN / view.scale))}
                stroke={COLORS.select}
                strokeDasharray="3 3"
            />
            {dot(turnPoint(z, TURN / view.scale), 'turn', isZone(z) ? 'zone-turn' : 'obstacle-turn')}
        </>
    );

    return (
        <Box
            ref={frame}
            data-testid="shading-plan"
            sx={{
                position: 'relative',
                width: '100%',
                height: props.height,
                overflow: 'hidden',
                touchAction: 'none',
                userSelect: 'none',
                background: paper,
                cursor: drawing ? 'crosshair' : drag?.kind === 'pan' ? 'grabbing' : 'default',
            }}
        >
            <svg
                width={width}
                height={props.height}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerCancel}
                onDoubleClick={() => corners.length >= 3 && closeSlab(corners)}
            >
                {outdoor.map((p, i) => (
                    <polygon
                        key={`o${i}`}
                        points={path(view, p.footprint)}
                        fill={p.kind === 'hedge' ? COLORS.hedge : COLORS.balcony}
                        fillOpacity={p.kind === 'slab' ? 0.15 : 0.35}
                        stroke={p.kind === 'hedge' ? COLORS.hedge : COLORS.balcony}
                        strokeDasharray={p.kind === 'slab' ? '6 4' : undefined}
                    />
                ))}
                {rooms.map(r => (
                    <polygon
                        key={r.id}
                        points={path(view, r.points)}
                        fill={roomFill}
                        stroke={ink}
                        strokeOpacity={0.15}
                    />
                ))}
                {patchPath && (
                    <path
                        d={patchPath}
                        transform={`scale(${view.scale}) translate(${-view.x} ${-view.z})`}
                        fill={spotlight ? COLORS.patchStrong : COLORS.patch}
                        fillOpacity={spotlight ? 1 : dark ? 0.45 : 0.75}
                        pointerEvents="none"
                        data-testid="shading-plan-patches"
                    />
                )}
                {mirrorPath && (
                    <path
                        d={mirrorPath}
                        transform={`scale(${view.scale}) translate(${-view.x} ${-view.z})`}
                        fill={spotlight ? COLORS.patchMirrorStrong : COLORS.patchMirror}
                        fillOpacity={spotlight ? 0.9 : dark ? 0.4 : 0.85}
                        pointerEvents="none"
                        data-testid="shading-plan-mirror-patches"
                    />
                )}
                {props.furniture &&
                    scene.furniture
                        .filter(f => f.floor === floor)
                        .map(f => (
                            <polygon
                                key={f.id}
                                points={path(view, f.footprint)}
                                fill={COLORS.furniture}
                                fillOpacity={spotlight ? 0 : 0.18}
                                stroke={COLORS.furniture}
                                strokeOpacity={spotlight ? 0.35 : 0.6}
                            >
                                <title>{f.name}</title>
                            </polygon>
                        ))}
                {walls.map((p, i) => (
                    <polygon
                        key={`w${i}`}
                        points={path(view, p.footprint)}
                        fill={wallFill}
                    />
                ))}
                {walls.flatMap((p, i) => {
                    const w = p.wall;
                    if (!w) {
                        return [];
                    }
                    const d = w.rows[1];
                    const thick = Math.max(2, Math.abs(w.rows[0] - w.rows[2]) * view.scale);
                    const along = (
                        s0: number,
                        s1: number,
                        across = d,
                    ): { x1: number; y1: number; x2: number; y2: number } => {
                        const at = (s: number): Point => [
                            w.a[0] + w.ax[0] * s - w.ax[1] * across,
                            w.a[1] + w.ax[1] * s + w.ax[0] * across,
                        ];
                        return line(at(s0), at(s1));
                    };
                    return w.holes.map(h => {
                        // a front door with glass is a window too
                        const window = scene.windows.find(x => x.key === h.key);
                        const hot = !!window && props.hotWindows.has(h.key);
                        const leaf = w.exterior || !props.doorsOpen ? h.leaf : undefined;
                        const leafWidth = leaf ? Math.max(2, (leaf.d1 - leaf.d0) * view.scale) : 0;
                        const leafAt = leaf ? (leaf.d0 + leaf.d1) / 2 : 0;
                        return (
                            <g
                                key={`h${i}-${h.key}-${h.s0}`}
                                data-window={window ? h.key : undefined}
                                data-hot={hot || undefined}
                            >
                                {window && <title>{window.name}</title>}
                                <line
                                    {...along(h.s0, h.s1)}
                                    strokeWidth={h.kind === 'window' ? thick : thick + 1}
                                    stroke={h.kind !== 'window' ? roomFill : COLORS.window}
                                />
                                {leaf && (
                                    <line
                                        {...along(h.s0, h.s1, leafAt)}
                                        strokeWidth={leafWidth}
                                        stroke={COLORS.door}
                                    />
                                )}
                                {leaf?.glass.map(g => (
                                    <line
                                        key={g.s0}
                                        {...along(g.s0, g.s1, leafAt)}
                                        strokeWidth={leafWidth + 2}
                                        stroke={COLORS.window}
                                    />
                                ))}
                            </g>
                        );
                    });
                })}
                {top &&
                    scene.windows
                        .filter(w => w.roof)
                        .map(w => {
                            const hot = props.hotWindows.has(w.key);
                            return (
                                <polygon
                                    key={w.key}
                                    points={path(
                                        view,
                                        w.outline.map((p): Point => [p[0], p[2]]),
                                    )}
                                    fill={COLORS.window}
                                    fillOpacity={0.25}
                                    stroke={COLORS.window}
                                    strokeDasharray="4 3"
                                    data-window={w.key}
                                    data-hot={hot || undefined}
                                >
                                    <title>{w.name}</title>
                                </polygon>
                            );
                        })}
                {sunAngle !== null &&
                    [...scene.windows, ...scene.passages.map(p => ({ ...p, roof: false }))]
                        .filter(w => (w.roof ? top : w.floor === floor) && w.outline.length > 0)
                        .filter(w => props.litWindows.has(w.key) || props.hotWindows.has(w.key))
                        // windows one above the other share their place in the plan: the stronger arrow on top
                        .sort((p, q) => Number(props.hotWindows.has(p.key)) - Number(props.hotWindows.has(q.key)))
                        .map(w => {
                            // a small arrow from the side of the sun onto the window, stronger where a blind comes down
                            const hot = props.hotWindows.has(w.key);
                            const [cx, cy] = toScreen(view, [
                                w.outline.reduce((sum, p) => sum + p[0], 0) / w.outline.length,
                                w.outline.reduce((sum, p) => sum + p[2], 0) / w.outline.length,
                            ]);
                            const [sx, sy] = [Math.sin(sunAngle), -Math.cos(sunAngle)];
                            const at = (along: number, beside = 0): string =>
                                `${(cx + sx * along - sy * beside).toFixed(1)},${(cy + sy * along + sx * beside).toFixed(1)}`;
                            const color = hot ? COLORS.windowHot : COLORS.arrow;
                            const wide = hot ? 3.5 : 2.5;
                            return (
                                <g
                                    key={`sun-${w.key}`}
                                    pointerEvents="none"
                                    data-sun-arrow={w.key}
                                    data-hot={hot || undefined}
                                >
                                    <polyline
                                        points={`${at(30)} ${at(14)}`}
                                        stroke={color}
                                        strokeWidth={wide}
                                        strokeLinecap="round"
                                    />
                                    <polygon
                                        points={`${at(6)} ${at(16, wide + 2.5)} ${at(16, -wide - 2.5)}`}
                                        fill={color}
                                    />
                                </g>
                            );
                        })}
                {scene.mirrors
                    .filter(m => m.floor === floor)
                    .map(m => {
                        const end = (k: number): Point =>
                            toScreen(view, [m.o[0] + (m.eu[0] * m.w * k) / 2, m.o[2] + (m.eu[2] * m.w * k) / 2]);
                        const [x1, y1] = end(-1);
                        const [x2, y2] = end(1);
                        const on = props.mirrors.has(m.key);
                        const [cx, cy] = toScreen(view, [m.o[0], m.o[2]]);
                        return (
                            <g
                                key={m.key}
                                opacity={on ? 1 : 0.45}
                                data-mirror={m.key}
                            >
                                <line
                                    x1={x1}
                                    y1={y1}
                                    x2={x2}
                                    y2={y2}
                                    stroke={COLORS.mirror}
                                    strokeWidth={on ? 4 : 2}
                                    strokeLinecap="round"
                                />
                                <line
                                    x1={cx}
                                    y1={cy}
                                    x2={cx + m.n[0] * 10}
                                    y2={cy + m.n[2] * 10}
                                    stroke={COLORS.mirror}
                                    strokeWidth={1.5}
                                />
                                <title>{m.name}</title>
                            </g>
                        );
                    })}
                {rooms.map(r => {
                    const [x, y] = toScreen(view, labelPoint(r.points));
                    return (
                        view.scale > 18 && (
                            <text
                                key={`n${r.id}`}
                                x={x}
                                y={y}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                fontSize={11}
                                fill={ink}
                                fillOpacity={0.55}
                                pointerEvents="none"
                            >
                                {r.name}
                            </text>
                        )
                    );
                })}
                {obstaclesHere.map(o => {
                    const chosen = o.id === chosenObstacle?.id;
                    const color = o.enabled ? COLORS.obstacle : COLORS.zoneOff;
                    return (
                        <g
                            key={o.id}
                            data-obstacle={o.id}
                        >
                            <polygon
                                points={path(view, zoneCorners(o))}
                                fill={color}
                                fillOpacity={chosen ? 0.55 : 0.4}
                                stroke={color}
                                strokeWidth={chosen ? 2.5 : 1.5}
                                strokeDasharray={o.enabled ? undefined : '5 4'}
                                style={{ cursor: drawing ? 'crosshair' : 'move' }}
                            >
                                <title>{o.name}</title>
                            </polygon>
                            {chosen && !drawing && boxHandles(o, color)}
                        </g>
                    );
                })}
                {here.map(z => {
                    const hot = props.hotZones.has(z.id);
                    const color = !z.enabled
                        ? COLORS.zoneOff
                        : hot
                          ? COLORS.zoneHot
                          : props.litZones.has(z.id)
                            ? COLORS.lit
                            : COLORS.zone;
                    const chosen = z.id === chosenZone?.id;
                    const [x, y] = toScreen(view, [z.x, z.z]);
                    return (
                        <g
                            key={z.id}
                            data-zone={z.id}
                            data-hot={hot || undefined}
                        >
                            <polygon
                                points={path(view, zoneCorners(z))}
                                fill={color}
                                fillOpacity={chosen ? 0.5 : 0.35}
                                stroke={color}
                                strokeWidth={chosen ? 2.5 : 1.5}
                                strokeDasharray={z.enabled ? undefined : '5 4'}
                                style={{ cursor: drawing ? 'crosshair' : 'move' }}
                            />
                            <text
                                x={x}
                                y={y}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                fontSize={12}
                                fontWeight={600}
                                fill={ink}
                                pointerEvents="none"
                            >
                                {z.name}
                            </text>
                            {chosen && !drawing && boxHandles(z, color)}
                        </g>
                    );
                })}
                {mirrorsHere.map(m => {
                    const chosen = m.id === chosenMirror?.id;
                    const [nx, nz] = paneNormal(m);
                    const tip: Point = [m.x + (nx * 12) / view.scale, m.z + (nz * 12) / view.scale];
                    return (
                        <g
                            key={m.id}
                            opacity={m.enabled ? 1 : 0.45}
                            data-own-mirror={m.id}
                        >
                            <line
                                {...line(...paneEnds(m))}
                                stroke={chosen ? COLORS.select : COLORS.mirror}
                                strokeWidth={chosen ? 5 : 4}
                                strokeLinecap="round"
                                style={{ cursor: drawing ? 'crosshair' : 'move' }}
                            />
                            <line
                                {...line([m.x, m.z], tip)}
                                stroke={COLORS.mirror}
                                strokeWidth={2}
                            />
                            {chosen && !drawing && (
                                <>
                                    <line
                                        {...line(tip, turnHandle(m))}
                                        stroke={COLORS.select}
                                        strokeDasharray="3 3"
                                    />
                                    {dot(turnHandle(m), 'turn', 'turn')}
                                </>
                            )}
                            <title>{m.name}</title>
                        </g>
                    );
                })}
                {props.sensors.map(s => {
                    const [x, y] = toScreen(view, [s.place.x, s.place.z]);
                    return (
                        <g
                            key={s.index}
                            data-testid={`plan-sensor-${s.index}`}
                            data-lit={s.lit || undefined}
                            style={{ cursor: drawing ? 'crosshair' : 'move' }}
                        >
                            <circle
                                cx={x}
                                cy={y}
                                r={8}
                                fill={s.lit ? COLORS.sun : COLORS.sensorShaded}
                                stroke={ink}
                                strokeWidth={1.5}
                            />
                            <circle
                                cx={x}
                                cy={y}
                                r={2.5}
                                fill={ink}
                            />
                            <text
                                x={x + 12}
                                y={y}
                                dominantBaseline="middle"
                                fontSize={12}
                                fill={ink}
                                pointerEvents="none"
                            >
                                {s.name}
                            </text>
                        </g>
                    );
                })}
                {chosenWall && (
                    <g pointerEvents="none">
                        <line
                            {...line(chosenWall.a, chosenWall.b)}
                            stroke={COLORS.select}
                            strokeWidth={3}
                        />
                        {dot(chosenWall.a, 'a', 'wall-a')}
                        {dot(chosenWall.b, 'b', 'wall-b')}
                    </g>
                )}
                {chosenEnds && (
                    <line
                        {...line(...chosenEnds)}
                        stroke={COLORS.select}
                        strokeWidth={5}
                        pointerEvents="none"
                    />
                )}
                {chosenSlab && (
                    <g pointerEvents="none">
                        <polygon
                            points={path(view, chosenSlab.points)}
                            fill="none"
                            stroke={COLORS.select}
                            strokeWidth={2}
                        />
                        {chosenSlab.points.map((p, i) => dot(p, `c${i}`, `corner-${i}`))}
                    </g>
                )}
                {drag?.kind === 'wall' && (
                    <line
                        {...line(drag.from, drag.to)}
                        stroke={COLORS.select}
                        strokeWidth={Math.max(2, 0.3 * view.scale)}
                        strokeOpacity={0.6}
                    />
                )}
                {corners.length > 0 && (
                    <g pointerEvents="none">
                        <polyline
                            points={path(view, hover ? [...corners, hover] : corners)}
                            fill={COLORS.balcony}
                            fillOpacity={0.2}
                            stroke={COLORS.select}
                            strokeDasharray="5 4"
                        />
                        {dot(corners[0], 'first', 'slab-first')}
                    </g>
                )}
                {drawn && (
                    <polygon
                        points={path(view, zoneCorners(drawn))}
                        fill={drag?.kind === 'draw' && drag.what === 'obstacle' ? COLORS.obstacle : COLORS.zone}
                        fillOpacity={0.25}
                        stroke={drag?.kind === 'draw' && drag.what === 'obstacle' ? COLORS.obstacle : COLORS.zone}
                        strokeDasharray="5 4"
                    />
                )}
                <g
                    transform={`translate(${compass.x} ${compass.y})`}
                    pointerEvents="none"
                >
                    <circle
                        r={compass.r}
                        fill={paper}
                        fillOpacity={0.85}
                        stroke={ink}
                        strokeOpacity={0.3}
                    />
                    <g transform={`rotate(${scene.north})`}>
                        <polygon
                            points={`0,${-compass.r + 5} 6,4 0,0 -6,4`}
                            fill="#d32f2f"
                        />
                        <polygon
                            points={`0,${compass.r - 5} 6,-4 0,0 -6,-4`}
                            fill={ink}
                            fillOpacity={0.35}
                        />
                    </g>
                    <text
                        x={Math.sin(north) * (compass.r + 9)}
                        y={-Math.cos(north) * (compass.r + 9)}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={12}
                        fontWeight={700}
                        fill={ink}
                    >
                        {t('compassNorth')}
                    </text>
                    {sunAngle !== null && (
                        <circle
                            cx={Math.sin(sunAngle) * compass.r}
                            cy={-Math.cos(sunAngle) * compass.r}
                            r={6}
                            fill={COLORS.sun}
                            stroke="#e65100"
                            data-testid="shading-plan-sun"
                        />
                    )}
                </g>
            </svg>
        </Box>
    );
}
