/**
 * Triangles for drawing the bodies of the scene: walls with their openings and their top under a roof, upright
 * bodies, roof faces with their windows. Pure logic without React; the result is a flat list of corner coordinates
 * (x, y, z per corner, three corners per triangle).
 */

import { ShapeUtils, Vector2 } from 'three';
import type { Panel, Prism, WallHole, WallShape } from '../../src/lib/scene';

export type P2 = [number, number];
export type P3 = [number, number, number];

/** Size of the squares a ceiling under a roof is drawn with (m). */
const CEILING_CELL = 0.125;

function tri(out: number[], a: P3, b: P3, c: P3): void {
    out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

function quad(out: number[], a: P3, b: P3, c: P3, d: P3): void {
    tri(out, a, b, c);
    tri(out, a, c, d);
}

/** A polygon without the corners that repeat the one before. */
function clean(points: readonly P2[]): P2[] {
    const out: P2[] = [];
    for (const p of points) {
        const last = out[out.length - 1];
        if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 1e-9) {
            out.push(p);
        }
    }
    if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-9) {
        out.pop();
    }
    return out;
}

/**
 * A polygon with holes as triangles.
 *
 * @param contour its corners
 * @param holes corners of each hole, inside the polygon
 */
export function triangulate(contour: readonly P2[], holes: readonly (readonly P2[])[] = []): [P2, P2, P2][] {
    const outer = clean(contour);
    if (outer.length < 3) {
        return [];
    }
    const inner = holes.map(clean).filter(h => h.length >= 3);
    const all = [...outer, ...inner.flat()];
    const vec = (p: P2): Vector2 => new Vector2(p[0], p[1]);
    return ShapeUtils.triangulateShape(
        outer.map(vec),
        inner.map(h => h.map(vec)),
    ).map(([a, b, c]) => [all[a], all[b], all[c]]);
}

/**
 * An upright body over a polygon of the plan.
 *
 * @param footprint its outline in the plan (x, z)
 * @param y0 lower face
 * @param y1 upper face
 */
export function prismMesh(footprint: readonly P2[], y0: number, y1: number): number[] {
    const out: number[] = [];
    const ring = clean(footprint);
    for (const [a, b, c] of triangulate(ring)) {
        tri(out, [a[0], y1, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]]);
        tri(out, [a[0], y0, a[1]], [c[0], y0, c[1]], [b[0], y0, b[1]]);
    }
    if (y1 - y0 > 1e-9) {
        for (let i = 0; i < ring.length; i++) {
            const p = ring[i];
            const q = ring[(i + 1) % ring.length];
            quad(out, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]);
        }
    }
    return out;
}

/** Height of the top of a wall in one of its rows, between its columns. */
function topAt(w: WallShape, row: number, s: number): number {
    const line = w.top[row];
    const c = Math.max(0, Math.min(line.length - 1, (s - w.s0) / w.step));
    const i = Math.min(line.length - 2, Math.floor(c));
    return line[i] * (1 - (c - i)) + line[i + 1] * (c - i);
}

/** Where a line along a wall, `d` to the left of its axis, runs over its footprint: first and last s. */
function rowRange(w: WallShape, footprint: readonly P2[], d: number): [number, number] | null {
    let lo = Infinity;
    let hi = -Infinity;
    const local = footprint.map(([x, z]): P2 => {
        const px = x - w.a[0];
        const pz = z - w.a[1];
        return [px * w.ax[0] + pz * w.ax[1], -px * w.ax[1] + pz * w.ax[0]];
    });
    for (let i = 0; i < local.length; i++) {
        const [s0, d0] = local[i];
        const [s1, d1] = local[(i + 1) % local.length];
        if (d0 > d === d1 > d) {
            continue;
        }
        const s = s0 + ((s1 - s0) * (d - d0)) / (d1 - d0);
        lo = Math.min(lo, s);
        hi = Math.max(hi, s);
    }
    return hi - lo > 1e-6 ? [lo, hi] : null;
}

/**
 * A wall: its two faces with the openings cut out and the top as high as the roof lets it be, the top itself, the
 * ends and the reveals of the openings.
 *
 * @param prism a prism of the scene that is a wall
 */
export function wallMesh(prism: Pick<Prism, 'footprint' | 'y0' | 'y1' | 'wall'>): number[] {
    const w = prism.wall;
    if (!w) {
        return prismMesh(prism.footprint, prism.y0, prism.y1);
    }
    const out: number[] = [];
    const base = prism.y0;
    const at = (s: number, d: number, y: number): P3 => [
        w.a[0] + w.ax[0] * s - w.ax[1] * d,
        y,
        w.a[1] + w.ax[1] * s + w.ax[0] * d,
    ];
    const [dl, dm, dr] = w.rows;
    // just inside the faces: a line on the outline itself meets it nowhere reliably
    const inset = Math.min(1e-4, Math.abs(dl - dr) / 10);
    const side = dl >= dr ? 1 : -1;
    const ranges = [
        rowRange(w, prism.footprint, dl - side * inset),
        rowRange(w, prism.footprint, dm),
        rowRange(w, prism.footprint, dr + side * inset),
    ];
    const cols = w.top[0].length;
    const sEnd = w.s0 + w.step * (cols - 1);
    const range = (row: number): [number, number] => ranges[row] ?? ranges[1] ?? [w.s0, sEnd];
    // where the top bends, in any of its rows
    const marks: number[] = [w.s0, sEnd];
    for (let i = 1; i + 1 < cols; i++) {
        if (w.top.some(line => Math.abs(line[i - 1] + line[i + 1] - 2 * line[i]) > 1e-4)) {
            marks.push(w.s0 + i * w.step);
        }
    }
    for (const h of w.holes) {
        marks.push(h.s0, h.s1);
    }
    for (let row = 0; row < 3; row++) {
        marks.push(...range(row));
    }
    marks.sort((a, b) => a - b);
    const stops = marks.filter((s, i) => i === 0 || s - marks[i - 1] > 1e-6);

    // the two faces, slab by slab between the stops
    for (const row of [0, 2]) {
        const [from, to] = range(row);
        const d = w.rows[row];
        for (let i = 0; i + 1 < stops.length; i++) {
            const sa = Math.max(from, stops[i]);
            const sb = Math.min(to, stops[i + 1]);
            if (sb - sa < 1e-6) {
                continue;
            }
            const ta = topAt(w, row, sa);
            const tb = topAt(w, row, sb);
            const mid = (sa + sb) / 2;
            const open = w.holes.filter(h => h.s0 <= mid && mid <= h.s1).sort((p, q) => p.y0 - q.y0);
            let lower = base;
            const piece = (y0: number, y1: number): void => {
                const la = Math.min(y0, ta);
                const lb = Math.min(y0, tb);
                const ua = Math.min(y1, ta);
                const ub = Math.min(y1, tb);
                if (ua - la > 1e-6 || ub - lb > 1e-6) {
                    quad(out, at(sa, d, la), at(sb, d, lb), at(sb, d, ub), at(sa, d, ua));
                }
            };
            for (const h of open) {
                if (h.y0 > lower) {
                    piece(lower, h.y0);
                }
                lower = Math.max(lower, h.y1);
            }
            piece(lower, Infinity);
        }
    }
    // the top between the rows; each row ends where the footprint does, which gives the mitred ends
    const point = (row: number, s: number, y?: number): P3 => {
        const [from, to] = range(row);
        const c = Math.max(from, Math.min(to, s));
        return at(c, w.rows[row], y ?? topAt(w, row, c));
    };
    for (const row of [0, 1]) {
        for (let i = 0; i + 1 < stops.length; i++) {
            quad(
                out,
                point(row, stops[i]),
                point(row, stops[i + 1]),
                point(row + 1, stops[i + 1]),
                point(row + 1, stops[i]),
            );
        }
        for (const s of [-Infinity, Infinity]) {
            quad(out, point(row, s, base), point(row + 1, s, base), point(row + 1, s), point(row, s));
        }
    }
    // the reveals
    for (const h of w.holes) {
        const y0 = Math.max(base, h.y0);
        const top = (s: number): number => Math.min(h.y1, topAt(w, 1, s));
        if (h.s1 - h.s0 < 1e-6 || top(h.s0) - y0 < 1e-6) {
            continue;
        }
        quad(out, at(h.s0, dl, y0), at(h.s0, dr, y0), at(h.s0, dr, top(h.s0)), at(h.s0, dl, top(h.s0)));
        quad(out, at(h.s1, dl, y0), at(h.s1, dr, y0), at(h.s1, dr, top(h.s1)), at(h.s1, dl, top(h.s1)));
        quad(out, at(h.s0, dl, top(h.s0)), at(h.s1, dl, top(h.s1)), at(h.s1, dr, top(h.s1)), at(h.s0, dr, top(h.s0)));
        if (y0 > base + 1e-6) {
            quad(out, at(h.s0, dl, y0), at(h.s1, dl, y0), at(h.s1, dr, y0), at(h.s0, dr, y0));
        }
    }
    return out;
}

/**
 * The leaf of a shut door with its glass left open, as thick as it is. Nothing for an opening without a leaf.
 *
 * @param prism the wall the door sits in
 * @param hole the opening of the door
 */
export function leafMesh(prism: Pick<Prism, 'y0' | 'y1' | 'wall'>, hole: WallHole): number[] {
    const out: number[] = [];
    const { wall: w } = prism;
    const { leaf } = hole;
    const [y0, y1] = [Math.max(prism.y0, hole.y0), Math.min(prism.y1, hole.y1)];
    if (!w || !leaf || y1 - y0 < 1e-6) {
        return out;
    }
    const at = ([s, y]: P2, d: number): P3 => [
        w.a[0] + w.ax[0] * s - w.ax[1] * d,
        y,
        w.a[1] + w.ax[1] * s + w.ax[0] * d,
    ];
    const ring = (s0: number, s1: number, low: number, high: number): P2[] => [
        [s0, low],
        [s1, low],
        [s1, high],
        [s0, high],
    ];
    const outer = ring(hole.s0, hole.s1, y0, y1);
    const panes = leaf.glass.filter(g => g.y1 < y1).map(g => ring(g.s0, g.s1, g.y0, g.y1));
    for (const [a, b, c] of triangulate(outer, panes)) {
        for (const d of [leaf.d0, leaf.d1]) {
            tri(out, at(a, d), at(b, d), at(c, d));
        }
    }
    for (const edge of [outer, ...panes]) {
        for (let i = 0; i < edge.length; i++) {
            const [p, q] = [edge[i], edge[(i + 1) % edge.length]];
            quad(out, at(p, leaf.d0), at(q, leaf.d0), at(q, leaf.d1), at(p, leaf.d1));
        }
    }
    return out;
}

/**
 * A ceiling. Under a roof it is only drawn where the roof is above it, in small squares.
 *
 * @param prism a prism of the scene
 * @param cell size of the squares (m)
 */
export function ceilingMesh(
    prism: Pick<Prism, 'footprint' | 'y0' | 'y1' | 'under' | 'box'>,
    cell = CEILING_CELL,
): number[] {
    const under = prism.under;
    if (!under) {
        return prismMesh(prism.footprint, prism.y0, prism.y1);
    }
    const [x0, z0, x1, z1] = prism.box;
    const nx = Math.max(1, Math.ceil((x1 - x0) / cell));
    const nz = Math.max(1, Math.ceil((z1 - z0) / cell));
    const keep: boolean[] = [];
    let cut = false;
    for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
            const x = x0 + ((i + 0.5) * (x1 - x0)) / nx;
            const z = z0 + ((j + 0.5) * (z1 - z0)) / nz;
            const inside = pointInside([x, z], prism.footprint);
            const r = inside ? under(x, z) : null;
            // as the ray sees it: no ceiling where the roof is lower than it
            const low = r !== null && r < prism.y0 - 0.01;
            cut ||= low;
            keep.push(inside && !low);
        }
    }
    if (!cut) {
        return prismMesh(prism.footprint, prism.y0, prism.y1);
    }
    const out: number[] = [];
    for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
            if (!keep[j * nx + i]) {
                continue;
            }
            const xa = x0 + (i * (x1 - x0)) / nx;
            const xb = x0 + ((i + 1) * (x1 - x0)) / nx;
            const za = z0 + (j * (z1 - z0)) / nz;
            const zb = z0 + ((j + 1) * (z1 - z0)) / nz;
            for (const y of [prism.y0, prism.y1]) {
                quad(out, [xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb]);
            }
        }
    }
    return out;
}

function pointInside(p: P2, points: readonly P2[]): boolean {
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

/**
 * A flat piece of roof or gable with its windows left open, as thick as it is.
 *
 * @param panel a panel of the scene
 */
export function panelMesh(panel: Pick<Panel, 'o' | 'eu' | 'ev' | 'n' | 'pts' | 'thickness' | 'holes'>): number[] {
    const out: number[] = [];
    const { o, eu, ev, n } = panel;
    const at = ([u, v]: P2, k: number): P3 => [
        o[0] + eu[0] * u + ev[0] * v - n[0] * k,
        o[1] + eu[1] * u + ev[1] * v - n[1] * k,
        o[2] + eu[2] * u + ev[2] * v - n[2] * k,
    ];
    const holes = panel.holes.map(h => h.pts);
    const faces = panel.thickness > 1e-6 ? [0, panel.thickness] : [0];
    for (const [a, b, c] of triangulate(panel.pts, holes)) {
        for (const k of faces) {
            tri(out, at(a, k), at(b, k), at(c, k));
        }
    }
    if (faces.length > 1) {
        for (const ring of [panel.pts, ...holes].map(clean)) {
            for (let i = 0; i < ring.length; i++) {
                const p = ring[i];
                const q = ring[(i + 1) % ring.length];
                quad(out, at(p, 0), at(q, 0), at(q, panel.thickness), at(p, panel.thickness));
            }
        }
    }
    return out;
}

/**
 * A flat polygon in space, like the pane of a window.
 *
 * @param points its corners, all in one plane
 */
export function polygonMesh(points: readonly P3[]): number[] {
    const out: number[] = [];
    if (points.length < 3) {
        return out;
    }
    const o = points[0];
    const sub = (p: P3, q: P3): P3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
    const cross = (p: P3, q: P3): P3 => [
        p[1] * q[2] - p[2] * q[1],
        p[2] * q[0] - p[0] * q[2],
        p[0] * q[1] - p[1] * q[0],
    ];
    const length = (p: P3): number => Math.hypot(p[0], p[1], p[2]);
    const dot = (p: P3, q: P3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    let eu: P3 | null = null;
    let n: P3 | null = null;
    for (let i = 1; i + 1 < points.length && !n; i++) {
        const u = sub(points[i], o);
        const c = cross(u, sub(points[i + 1], o));
        if (length(c) > 1e-9 && length(u) > 1e-9) {
            eu = [u[0] / length(u), u[1] / length(u), u[2] / length(u)];
            n = [c[0] / length(c), c[1] / length(c), c[2] / length(c)];
        }
    }
    if (!eu || !n) {
        return out;
    }
    const ev = cross(n, eu);
    const flat = points.map((p): P2 => [dot(sub(p, o), eu), dot(sub(p, o), ev)]);
    const back = ([u, v]: P2): P3 => [
        o[0] + eu[0] * u + ev[0] * v,
        o[1] + eu[1] * u + ev[1] * v,
        o[2] + eu[2] * u + ev[2] * v,
    ];
    for (const [a, b, c] of triangulate(flat)) {
        tri(out, back(a), back(b), back(c));
    }
    return out;
}

/** Sum of the areas of the triangles of a mesh (m²). */
export function meshArea(mesh: readonly number[]): number {
    let sum = 0;
    for (let i = 0; i + 8 < mesh.length; i += 9) {
        const ux = mesh[i + 3] - mesh[i];
        const uy = mesh[i + 4] - mesh[i + 1];
        const uz = mesh[i + 5] - mesh[i + 2];
        const vx = mesh[i + 6] - mesh[i];
        const vy = mesh[i + 7] - mesh[i + 1];
        const vz = mesh[i + 8] - mesh[i + 2];
        sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
    return sum;
}

/** x0, y0, z0, x1, y1, z1 around the corners of a mesh. */
export function meshBox(mesh: readonly number[]): [number, number, number, number, number, number] {
    const box: [number, number, number, number, number, number] = [
        Infinity,
        Infinity,
        Infinity,
        -Infinity,
        -Infinity,
        -Infinity,
    ];
    for (let i = 0; i < mesh.length; i++) {
        box[i % 3] = Math.min(box[i % 3], mesh[i]);
        box[(i % 3) + 3] = Math.max(box[(i % 3) + 3], mesh[i]);
    }
    return box;
}
