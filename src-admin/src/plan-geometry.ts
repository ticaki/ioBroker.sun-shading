/** Pure helpers for the 2D plan: the view (zoom and pan) and moving and sizing boxes. No React, no socket. */

export type Point = [number, number];

/** A turned rectangle in the plan: middle, size before turning, degrees clockwise as the plan shows it. */
export type Box = { x: number; z: number; w: number; d: number; rotation: number };

/** What the plan shows: the point of the plan in the upper left corner and the pixels per metre. */
export type View = { x: number; z: number; scale: number };

/** Which side or corner of a box is dragged: -1, 0 or 1 along its width and along its depth. */
export type Handle = [-1 | 0 | 1, -1 | 0 | 1];

export const HANDLES: Handle[] = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
];

/** Smallest side of a box that is made with the mouse (m). */
export const MIN_SIZE = 0.05;

/** Rounds to centimetres. */
export function roundCm(v: number): number {
    return Math.round(v * 100) / 100;
}

export function toScreen(view: View, p: Point): Point {
    return [(p[0] - view.x) * view.scale, (p[1] - view.z) * view.scale];
}

export function toWorld(view: View, s: Point): Point {
    return [view.x + s[0] / view.scale, view.z + s[1] / view.scale];
}

/**
 * Zooms so that the point of the plan under the mouse stays there.
 *
 * @param view the view so far
 * @param s position of the mouse (px)
 * @param factor above 1 = closer
 * @param min smallest scale
 * @param max largest scale
 */
export function zoomAt(view: View, s: Point, factor: number, min = 5, max = 800): View {
    const scale = Math.min(max, Math.max(min, view.scale * factor));
    const [wx, wz] = toWorld(view, s);
    return { x: wx - s[0] / scale, z: wz - s[1] / scale, scale };
}

/** Moves the view by a distance on the screen (px). */
export function panBy(view: View, dx: number, dy: number): View {
    return { ...view, x: view.x - dx / view.scale, z: view.z - dy / view.scale };
}

/** Two fingers that move from one pair of places on the screen to another: what lies under them stays under them. */
export function pinchView(view: View, from: readonly [Point, Point], to: readonly [Point, Point]): View {
    const middle = ([a, b]: readonly [Point, Point]): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const apart = ([a, b]: readonly [Point, Point]): number => Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
    const [m0, m1] = [middle(from), middle(to)];
    return panBy(zoomAt(view, m0, apart(to) / apart(from)), m1[0] - m0[0], m1[1] - m0[1]);
}

/** x0, z0, x1, z1 around points; null without any. */
export function boundsOf(points: readonly Point[]): [number, number, number, number] | null {
    if (!points.length) {
        return null;
    }
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of points) {
        x0 = Math.min(x0, x);
        z0 = Math.min(z0, z);
        x1 = Math.max(x1, x);
        z1 = Math.max(z1, z);
    }
    return [x0, z0, x1, z1];
}

/**
 * The view that shows an area as large as possible, in the middle.
 *
 * @param bounds x0, z0, x1, z1 of the area
 * @param width width of the drawing (px)
 * @param height height of the drawing (px)
 * @param margin free space around the area (px)
 */
export function fitView(bounds: [number, number, number, number], width: number, height: number, margin = 24): View {
    const [x0, z0, x1, z1] = bounds;
    const w = Math.max(0.5, x1 - x0);
    const h = Math.max(0.5, z1 - z0);
    const scale = Math.max(1, Math.min((width - 2 * margin) / w, (height - 2 * margin) / h));
    return { x: (x0 + x1) / 2 - width / 2 / scale, z: (z0 + z1) / 2 - height / 2 / scale, scale };
}

function turn(box: Pick<Box, 'rotation'>): [number, number] {
    const r = (box.rotation * Math.PI) / 180;
    return [Math.cos(r), Math.sin(r)];
}

/** A point of the plan in the frame of a box: along its width and its depth, from its middle. */
export function toLocal(box: Box, p: Point): Point {
    const [c, s] = turn(box);
    const x = p[0] - box.x;
    const z = p[1] - box.z;
    return [x * c + z * s, -x * s + z * c];
}

export function fromLocal(box: Box, p: Point): Point {
    const [c, s] = turn(box);
    return [box.x + p[0] * c - p[1] * s, box.z + p[0] * s + p[1] * c];
}

/** The four corners of a box in the plan, as the adapter counts them. */
export function boxCorners(box: Box): Point[] {
    return (
        [
            [-box.w / 2, -box.d / 2],
            [box.w / 2, -box.d / 2],
            [box.w / 2, box.d / 2],
            [-box.w / 2, box.d / 2],
        ] as Point[]
    ).map(p => fromLocal(box, p));
}

export function pointInBox(box: Box, p: Point, tolerance = 0): boolean {
    const [x, z] = toLocal(box, p);
    return Math.abs(x) <= box.w / 2 + tolerance && Math.abs(z) <= box.d / 2 + tolerance;
}

export function handlePoint(box: Box, handle: Handle): Point {
    return fromLocal(box, [(handle[0] * box.w) / 2, (handle[1] * box.d) / 2]);
}

/**
 * The handle of a box at a point of the plan, the nearest one within reach.
 *
 * @param box the box
 * @param p the point
 * @param tolerance how far away still counts (m)
 */
export function hitHandle(box: Box, p: Point, tolerance: number): Handle | null {
    let best: Handle | null = null;
    let bestDistance = tolerance;
    for (const handle of HANDLES) {
        const [x, z] = handlePoint(box, handle);
        const distance = Math.hypot(x - p[0], z - p[1]);
        if (distance <= bestDistance) {
            best = handle;
            bestDistance = distance;
        }
    }
    return best;
}

/**
 * A box with one side or corner dragged to a point; the opposite side stays where it is, also if the box is turned.
 *
 * @param box the box before
 * @param handle what is dragged
 * @param p where it is dragged to
 * @param min smallest side (m)
 */
export function resizeBox(box: Box, handle: Handle, p: Point, min = MIN_SIZE): Box {
    const local = toLocal(box, p);
    const side = (h: number, size: number, at: number): [number, number] => {
        if (h === 0) {
            return [-size / 2, size / 2];
        }
        return h > 0 ? [-size / 2, Math.max(-size / 2 + min, at)] : [Math.min(size / 2 - min, at), size / 2];
    };
    const [x0, x1] = side(handle[0], box.w, local[0]);
    const [z0, z1] = side(handle[1], box.d, local[1]);
    const [x, z] = fromLocal(box, [(x0 + x1) / 2, (z0 + z1) / 2]);
    return { x: roundCm(x), z: roundCm(z), w: roundCm(x1 - x0), d: roundCm(z1 - z0), rotation: box.rotation };
}

/** A box moved as far as the mouse went since it was taken. */
export function moveBox(box: Box, from: Point, to: Point): Box {
    return { ...box, x: roundCm(box.x + to[0] - from[0]), z: roundCm(box.z + to[1] - from[1]) };
}

/** The upright box between two points that were dragged open; null if it is too small to be meant. */
export function boxFromDrag(a: Point, b: Point, min = MIN_SIZE): Box | null {
    const w = roundCm(Math.abs(b[0] - a[0]));
    const d = roundCm(Math.abs(b[1] - a[1]));
    if (w < min || d < min) {
        return null;
    }
    return { x: roundCm((a[0] + b[0]) / 2), z: roundCm((a[1] + b[1]) / 2), w, d, rotation: 0 };
}

/**
 * The rotation with which the upper side of a box (the one its turning handle stands on) looks from its middle
 * towards a point, in steps.
 *
 * @param box the box
 * @param p the point its upper side shall look to
 * @param step degrees it snaps to
 */
export function boxRotationTowards(box: Pick<Box, 'x' | 'z' | 'rotation'>, p: Point, step = 5): number {
    const [dx, dz] = [p[0] - box.x, p[1] - box.z];
    if (Math.hypot(dx, dz) < 1e-9) {
        return box.rotation;
    }
    const degrees = (Math.atan2(dx, -dz) * 180) / Math.PI;
    return (((Math.round(degrees / step) * step) % 360) + 360) % 360;
}

/**
 * Where the handle that turns a box stands: beyond the middle of its upper side.
 *
 * @param box the box
 * @param distance how far beyond the side (m)
 */
export function turnPoint(box: Box, distance: number): Point {
    return fromLocal(box, [0, -box.d / 2 - distance]);
}

/** The middle of a polygon for its label: the mean of its corners. */
export function labelPoint(points: readonly Point[]): Point {
    const n = points.length || 1;
    return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
}

/** An upright rectangle seen from above: a mirror. At rotation 0 it looks downwards in the plan. */
export type Pane = { x: number; z: number; w: number; rotation: number };

/** Direction a pane looks to in the plan. */
export function paneNormal(pane: Pick<Pane, 'rotation'>): Point {
    const r = (pane.rotation * Math.PI) / 180;
    return [-Math.sin(r), Math.cos(r)];
}

/** The two ends of a pane in the plan. */
export function paneEnds(pane: Pane): [Point, Point] {
    const r = (pane.rotation * Math.PI) / 180;
    const [ux, uz] = [(Math.cos(r) * pane.w) / 2, (Math.sin(r) * pane.w) / 2];
    return [
        [pane.x - ux, pane.z - uz],
        [pane.x + ux, pane.z + uz],
    ];
}

/**
 * The rotation with which a pane looks from its middle towards a point, in steps.
 *
 * @param pane the pane
 * @param p the point it shall look to
 * @param step degrees it snaps to
 */
export function rotationTowards(pane: Pick<Pane, 'x' | 'z'>, p: Point, step = 5): number {
    const [dx, dz] = [p[0] - pane.x, p[1] - pane.z];
    if (Math.hypot(dx, dz) < 1e-9) {
        return 0;
    }
    const degrees = (Math.atan2(-dx, dz) * 180) / Math.PI;
    return (((Math.round(degrees / step) * step) % 360) + 360) % 360;
}

/**
 * Where a point lies along a line from a to b and how far beside it.
 *
 * @param a start of the line
 * @param b end of the line
 * @param p the point
 * @returns s = distance from a along the line of the nearest point on it, distance = how far p is from that point
 */
export function alongSegment(a: Point, b: Point, p: Point): { s: number; distance: number; length: number } {
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const length = Math.hypot(dx, dz);
    if (length < 1e-9) {
        return { s: 0, distance: Math.hypot(p[0] - a[0], p[1] - a[1]), length: 0 };
    }
    const s = Math.max(0, Math.min(length, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length));
    return { s, distance: Math.hypot(a[0] + (dx * s) / length - p[0], a[1] + (dz * s) / length - p[1]), length };
}

export function pointInPolygon(p: Point, points: readonly Point[]): boolean {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, zi] = points[i];
        const [xj, zj] = points[j];
        if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}
