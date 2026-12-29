/**
 * Follows a ray of the sun through the house: from a point towards the sun, through every wall, floor and roof on
 * its way. Walls and roofs have their thickness, so the reveal of a window shades as it does in the house.
 */

import type { Vec2 } from './home3d/model';
import { pointInPolygon } from './home3d/model';
import type { Panel, PanelHole, Prism, Scene, SceneMirror, WallShape } from './scene';
import type { V3 } from './sun';

export type TraceOptions = {
    /**
     * doors between rooms let the sun through; passages and doors of glass always do. An outer door is always shut:
     * the sun comes in through its glass only
     */
    doorsOpen: boolean;
    /** mirrors that throw the sun on */
    mirrors?: readonly SceneMirror[];
};

export type TraceResult = {
    /** something stands between the point and the sun */
    blocked: boolean;
    /** what it is, for explaining */
    by?: { kind: string; id: string };
    /** keys of the windows the ray goes through */
    through: string[];
};

/** A ray starts this far from its point, so that the face the point lies on does not shade it (m). */
const START = 1e-4;
/** Distance of the checks along a ray inside a wall (m). */
const WALL_STEP = 0.01;
const WALL_CHECKS = 96;

/**
 * Where a ray runs over a polygon of the plan: pairs of distances along the ray (in, out), from its start on.
 *
 * @param poly corners of the polygon
 * @param ox start x
 * @param oz start z
 * @param dx direction x
 * @param dz direction z
 */
export function spansOver(poly: readonly Vec2[], ox: number, oz: number, dx: number, dz: number): [number, number][] {
    if (Math.abs(dx) < 1e-12 && Math.abs(dz) < 1e-12) {
        return pointInPolygon([ox, oz], poly) ? [[START, Infinity]] : [];
    }
    const ts: number[] = [];
    for (let i = 0; i < poly.length; i++) {
        const [px, pz] = poly[i];
        const [qx, qz] = poly[(i + 1) % poly.length];
        const ex = qx - px;
        const ez = qz - pz;
        const den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-12) {
            continue;
        }
        const k = ((px - ox) * dz - (pz - oz) * dx) / den;
        // half open: a corner belongs to one of its two edges
        if (k < 0 || k >= 1) {
            continue;
        }
        ts.push(((px - ox) * ez - (pz - oz) * ex) / den);
    }
    ts.sort((a, b) => a - b);
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < ts.length; i += 2) {
        if (ts[i + 1] > START) {
            out.push([Math.max(START, ts[i]), ts[i + 1]]);
        }
    }
    return out;
}

/**
 * Height of the top of a wall over a point of its footprint.
 *
 * @param w the wall
 * @param s distance along the wall from its start
 * @param d distance from its line to the left
 */
function wallTop(w: WallShape, s: number, d: number): number {
    const cols = w.top[0].length;
    const c = Math.max(0, Math.min(cols - 1, (s - w.s0) / w.step));
    const i = Math.min(cols - 2, Math.floor(c));
    const f = c - i;
    const at = (row: number): number => w.top[row][i] * (1 - f) + w.top[row][i + 1] * f;
    // rows: left face, middle, right face
    const [d0, d1, d2] = w.rows;
    if (d >= d1) {
        const k = d0 - d1 > 1e-9 ? Math.min(1, (d - d1) / (d0 - d1)) : 0;
        return at(1) * (1 - k) + at(0) * k;
    }
    const k = d1 - d2 > 1e-9 ? Math.min(1, (d1 - d) / (d1 - d2)) : 0;
    return at(1) * (1 - k) + at(2) * k;
}

/**
 * Where a ray is stopped inside a wall between two distances: the distance along the ray, or -1 if it gets
 * through. Windows it goes through are added to `through`.
 *
 * @param w the wall
 * @param o start of the ray
 * @param d direction of the ray
 * @param t0 distance along the ray where it enters the wall
 * @param t1 distance where it leaves it
 * @param opt what is open
 * @param through keys of the windows the ray goes through
 */
function wallStops(
    w: WallShape,
    o: V3,
    d: V3,
    t0: number,
    t1: number,
    opt: TraceOptions,
    through: Set<string>,
): number {
    const n = Math.min(WALL_CHECKS, Math.max(3, Math.ceil((t1 - t0) / WALL_STEP) + 1));
    for (let i = 0; i < n; i++) {
        const t = t0 + ((t1 - t0) * i) / (n - 1);
        const x = o[0] + d[0] * t - w.a[0];
        const y = o[1] + d[1] * t;
        const z = o[2] + d[2] * t - w.a[1];
        const s = x * w.ax[0] + z * w.ax[1];
        const across = -x * w.ax[1] + z * w.ax[0];
        if (y >= wallTop(w, s, across)) {
            continue;
        }
        let open = false;
        for (const h of w.holes) {
            if (s < h.s0 || s > h.s1 || y < h.y0 || y > h.y1) {
                continue;
            }
            if (h.kind === 'window') {
                through.add(h.key);
                open = true;
            } else if (h.kind === 'passage' || (h.kind === 'door' && opt.doorsOpen && !w.exterior)) {
                open = true;
            } else if (h.leaf) {
                // only the leaf stands in the way, not the whole depth of the wall
                const { d0, d1, glass } = h.leaf;
                if (across < d0 || across > d1) {
                    open = true;
                } else if (glass.some(g => s >= g.s0 && s <= g.s1 && y >= g.y0 && y <= g.y1)) {
                    open = true;
                    if (w.exterior) {
                        through.add(h.key);
                    }
                }
            }
            break;
        }
        if (!open) {
            return t;
        }
    }
    return -1;
}

/**
 * Where a ray is stopped by a body: the distance along the ray, or -1 if it is not.
 *
 * @param p the body
 * @param o start of the ray
 * @param d direction of the ray
 * @param opt what is open
 * @param through keys of the windows the ray goes through
 * @param reach how far the ray is followed
 */
function prismStops(p: Prism, o: V3, d: V3, opt: TraceOptions, through: Set<string>, reach: number): number {
    // the box around it first
    const [bx0, bz0, bx1, bz1] = p.box;
    let lo = START;
    let hi = reach;
    for (const [c, e, b0, b1] of [
        [o[0], d[0], bx0, bx1],
        [o[1], d[1], p.y0, p.y1],
        [o[2], d[2], bz0, bz1],
    ]) {
        if (Math.abs(e) < 1e-12) {
            if (c < b0 || c > b1) {
                return -1;
            }
            continue;
        }
        const ta = (b0 - c) / e;
        const tb = (b1 - c) / e;
        lo = Math.max(lo, Math.min(ta, tb));
        hi = Math.min(hi, Math.max(ta, tb));
        if (hi < lo) {
            return -1;
        }
    }
    for (const [a, b] of spansOver(p.footprint, o[0], o[2], d[0], d[2])) {
        const t0 = Math.max(a, lo);
        const t1 = Math.min(b, hi);
        if (!(t1 - t0 > 1e-9)) {
            continue;
        }
        if (p.wall) {
            const at = wallStops(p.wall, o, d, t0, t1, opt, through);
            if (at >= 0) {
                return at;
            }
            continue;
        }
        if (p.under) {
            // a ceiling under a slope: only where the room is that high
            const t = (t0 + t1) / 2;
            const r = p.under(o[0] + d[0] * t, o[2] + d[2] * t);
            if (r !== null && r < p.y0 - 0.01) {
                continue;
            }
        }
        return t0;
    }
    return -1;
}

/**
 * Where a ray is stopped by a piece of roof: the distance along the ray, or -1 if it is not.
 *
 * @param p the piece of roof
 * @param o start of the ray
 * @param d direction of the ray
 * @param through keys of the windows the ray goes through
 * @param reach how far the ray is followed
 */
function panelStops(p: Panel, o: V3, d: V3, through: Set<string>, reach: number): number {
    const [x0, y0, z0, x1, y1, z1] = p.box;
    let lo = START;
    let hi = reach;
    for (const [c, e, b0, b1] of [
        [o[0], d[0], x0, x1],
        [o[1], d[1], y0, y1],
        [o[2], d[2], z0, z1],
    ]) {
        if (Math.abs(e) < 1e-12) {
            if (c < b0 - 1e-6 || c > b1 + 1e-6) {
                return -1;
            }
            continue;
        }
        const ta = (b0 - c) / e;
        const tb = (b1 - c) / e;
        lo = Math.max(lo, Math.min(ta, tb) - 1e-6);
        hi = Math.min(hi, Math.max(ta, tb) + 1e-6);
        if (hi < lo) {
            return -1;
        }
    }
    const den = d[0] * p.n[0] + d[1] * p.n[1] + d[2] * p.n[2];
    if (Math.abs(den) < 1e-9) {
        return -1;
    }
    const top = ((p.o[0] - o[0]) * p.n[0] + (p.o[1] - o[1]) * p.n[1] + (p.o[2] - o[2]) * p.n[2]) / den;
    // through its upper and its lower face, the nearer one first: a window lets a ray through that passes it on both
    const faces = p.thickness > 0 ? [top, top - p.thickness / den].sort((x, y) => x - y) : [top];
    const at = (t: number): Vec2 => {
        const q: V3 = [o[0] + d[0] * t - p.o[0], o[1] + d[1] * t - p.o[1], o[2] + d[2] * t - p.o[2]];
        return [q[0] * p.eu[0] + q[1] * p.eu[1] + q[2] * p.eu[2], q[0] * p.ev[0] + q[1] * p.ev[1] + q[2] * p.ev[2]];
    };
    // the window the ray is in between the faces, with the distance at which it entered it
    let hole: PanelHole | null = null;
    let entered = 0;
    for (const t of faces) {
        if (t >= reach) {
            continue;
        }
        const uv = at(t);
        const h = pointInPolygon(uv, p.pts) ? p.holes.find(x => pointInPolygon(uv, x.pts)) : undefined;
        if (t <= START) {
            // the ray starts on this face, or between the faces: in a window it is already inside the opening
            if (t > -1e-6 && h) {
                hole = h;
                entered = t;
            }
            continue;
        }
        if (h && (hole === null || hole === h)) {
            hole = h;
            entered = t;
            continue;
        }
        if (!h && !pointInPolygon(uv, p.pts) && hole === null) {
            // past the edge of the roof
            continue;
        }
        if (hole === null) {
            return t;
        }
        // it came in through a window and does not leave through it: it lands on the reveal, where it leaves
        // the opening between the two faces
        let lo = entered;
        let hi = t;
        for (let i = 0; i < 24; i++) {
            const mid = (lo + hi) / 2;
            if (pointInPolygon(at(mid), hole.pts)) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        return Math.max(hi, START * 2);
    }
    if (hole !== null) {
        through.add(hole.key);
    }
    return -1;
}

/**
 * Follows a ray from a point towards the sun.
 *
 * @param scene the house
 * @param origin the point (x, y, z)
 * @param toSun unit vector towards the sun
 * @param options what is open
 * @param reach how far to follow it (m); without it, to the sun
 */
export function trace(scene: Scene, origin: V3, toSun: V3, options: TraceOptions, reach = Infinity): TraceResult {
    const through = new Set<string>();
    for (const p of scene.prisms) {
        if (prismStops(p, origin, toSun, options, through, reach) >= 0) {
            return { blocked: true, by: { kind: p.kind, id: p.id }, through: [] };
        }
    }
    for (const p of scene.panels) {
        if (panelStops(p, origin, toSun, through, reach) >= 0) {
            return { blocked: true, by: { kind: p.kind, id: p.id }, through: [] };
        }
    }
    return { blocked: false, through: [...through] };
}

/**
 * Where a ray lands: the distance to the first thing that stops it, Infinity if nothing does.
 *
 * @param scene the house
 * @param origin start of the ray (x, y, z)
 * @param direction unit vector along the ray
 * @param options what is open
 */
export function landing(scene: Scene, origin: V3, direction: V3, options: TraceOptions): number {
    const through = new Set<string>();
    let nearest = Infinity;
    for (const p of scene.prisms) {
        const at = prismStops(p, origin, direction, options, through, nearest);
        if (at >= 0 && at < nearest) {
            nearest = at;
        }
    }
    for (const p of scene.panels) {
        const at = panelStops(p, origin, direction, through, nearest);
        if (at >= 0 && at < nearest) {
            nearest = at;
        }
    }
    return nearest;
}

/** The sun as a point sees it in a mirror. */
export type MirrorResult = {
    /** key of the mirror */
    mirror: string;
    /** where on the mirror the ray turns */
    at: V3;
    /** keys of the windows the ray goes through on its way */
    through: string[];
};

/**
 * Direction in which a mirror shows the sun: the direction towards the sun, turned over at the mirror.
 *
 * @param mirror the mirror
 * @param toSun unit vector towards the sun
 */
export function mirrored(mirror: Pick<SceneMirror, 'n'>, toSun: V3): V3 {
    const k = 2 * (toSun[0] * mirror.n[0] + toSun[1] * mirror.n[1] + toSun[2] * mirror.n[2]);
    return [toSun[0] - k * mirror.n[0], toSun[1] - k * mirror.n[1], toSun[2] - k * mirror.n[2]];
}

/**
 * Follows the sun to a point by way of one mirror: from the point to the mirror, and from there to the sun. Null if
 * the mirror does not throw the sun onto the point.
 *
 * @param scene the house
 * @param origin the point (x, y, z)
 * @param toSun unit vector towards the sun
 * @param mirror the mirror
 * @param options what is open
 */
export function traceMirror(
    scene: Scene,
    origin: V3,
    toSun: V3,
    mirror: SceneMirror,
    options: TraceOptions,
): MirrorResult | null {
    const n = mirror.n;
    // the sun must stand in front of the mirror
    if (toSun[0] * n[0] + toSun[1] * n[1] + toSun[2] * n[2] <= 1e-6) {
        return null;
    }
    const d = mirrored(mirror, toSun);
    const den = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
    const t =
        ((mirror.o[0] - origin[0]) * n[0] + (mirror.o[1] - origin[1]) * n[1] + (mirror.o[2] - origin[2]) * n[2]) / den;
    if (!(t > START)) {
        return null;
    }
    const at: V3 = [origin[0] + d[0] * t, origin[1] + d[1] * t, origin[2] + d[2] * t];
    const q: V3 = [at[0] - mirror.o[0], at[1] - mirror.o[1], at[2] - mirror.o[2]];
    const u = q[0] * mirror.eu[0] + q[1] * mirror.eu[1] + q[2] * mirror.eu[2];
    const v = q[0] * mirror.ev[0] + q[1] * mirror.ev[1] + q[2] * mirror.ev[2];
    if (Math.abs(u) > mirror.w / 2 || Math.abs(v) > mirror.h / 2) {
        return null;
    }
    const first = trace(scene, origin, d, options, t);
    if (first.blocked) {
        return null;
    }
    // from just in front of the glass, so that the wall it hangs on does not count
    const second = trace(scene, [at[0] + n[0] * 1e-3, at[1] + n[1] * 1e-3, at[2] + n[2] * 1e-3], toSun, options);
    if (second.blocked) {
        return null;
    }
    return { mirror: mirror.key, at, through: [...new Set([...first.through, ...second.through])] };
}
