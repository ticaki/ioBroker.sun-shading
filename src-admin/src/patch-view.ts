/**
 * Pure helpers for showing where the sun falls into the house: the light of every window, and what a mirror throws
 * on, is followed to the floors and walls it lands on, coarse where it lies on one surface and fine along its edges.
 * No React.
 */

import type { V3 } from '../../src/lib/sun';

/** What of a floor is needed to tell which points belong to it. */
export type FloorLevel = { id: string; elevation: number; height: number };

/** Light that lands this far under the floor of a storey still belongs to it: the sill of a window to the ground (m). */
export const BELOW_FLOOR = 0.3;

/** Surface of a flat polygon in space (m²). */
export function outlineArea(outline: readonly V3[]): number {
    const sum = [0, 0, 0];
    for (let i = 0; i < outline.length; i++) {
        const [p, q] = [outline[i], outline[(i + 1) % outline.length]];
        sum[0] += p[1] * q[2] - p[2] * q[1];
        sum[1] += p[2] * q[0] - p[0] * q[2];
        sum[2] += p[0] * q[1] - p[1] * q[0];
    }
    return Math.hypot(sum[0], sum[1], sum[2]) / 2;
}

/**
 * Size of the cells the windows are cut into to follow their light (m): the one that is wanted, or a larger one if
 * all windows together would give too many cells.
 *
 * @param windows the windows of the house
 * @param grid size that is wanted (m)
 * @param maxPoints most cells the page follows for all windows together
 */
export function patchGrid(windows: readonly { outline: readonly V3[] }[], grid: number, maxPoints: number): number {
    const g = Math.max(0.01, grid);
    const surface = windows.reduce((sum, w) => sum + outlineArea(w.outline), 0);
    return surface / (g * g) <= maxPoints ? g : Math.sqrt(surface / Math.max(1, maxPoints));
}

/**
 * The floor a point at some height belongs to: the highest one it lies in, from a little under its floor up to its
 * ceiling. What is above or below all of them counts to the top or the bottom floor.
 *
 * @param floors the floors of the house
 * @param y height of the point (m)
 */
export function floorAt(floors: readonly FloorLevel[], y: number): string | undefined {
    const up = [...floors].sort((p, q) => p.elevation - q.elevation);
    for (let i = up.length - 1; i >= 0; i--) {
        const f = up[i];
        if (y >= f.elevation - BELOW_FLOOR && (y < f.elevation + f.height || i === up.length - 1)) {
            return f.id;
        }
    }
    return up[0]?.id;
}

/** A flat piece of a surface the sun lies on: the corners of a polygon. */
export type PatchPiece = V3[];

/** A piece with its mean height and the place of its window in the list of windows. */
export type LandedPiece = { points: PatchPiece; y: number; window: number };

/** How the light is followed; the code of the adapter does it, a test can do it by hand. */
export type Follow = {
    /** something stands between the point and the sun */
    blocked: (p: V3) => boolean;
    /** how far the light goes on from the point into the house until it lands (m) */
    landing: (p: V3) => number;
};

/** A flat opening or pane that light comes from: a window the sun shines through, a mirror that throws it on. */
export type LightSource = {
    /** its corners */
    outline: readonly V3[];
    /** unit vector the light goes on with */
    direction: V3;
    follow: Follow;
};

/** How fine the light is followed. */
export type Refine = {
    /** size of the cells a window is cut into at first (m) */
    grid: number;
    /** how often a cell on the edge of the light is cut into four */
    depth: number;
    /** how often more a cell is cut into four in which the light bends from one surface onto another */
    kinkDepth: number;
    /** rays after which no cell is cut further */
    maxRays: number;
};

/** What was found out about one point in the opening of a window. */
type Sample = {
    /** the point in the opening */
    w: V3;
    /** the sun comes through here and lands in the house */
    lit: boolean;
    /** how far it goes on from the opening (m) */
    t: number;
    /** where it lands */
    p: V3;
};

/** A window with the frame its cells are counted in. */
type Pane = {
    /** place of the source in the list */
    index: number;
    direction: V3;
    follow: Follow;
    at: (x: number, y: number) => V3;
    inside: (x: number, y: number) => boolean;
    /** lower left corner of the cells and the size of one step of the lattice (m) */
    x0: number;
    y0: number;
    hx: number;
    hy: number;
    /** coarse cells in both directions */
    nx: number;
    ny: number;
    known: Map<number, Sample>;
    crossings: Map<string, Sample>;
};

/** A square piece of a window: its corner and its side in steps of the lattice. */
type Cell = { pane: Pane; i: number; j: number; size: number; depth: number };

const sub = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const dot = (p: V3, q: V3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const along = (p: V3, d: V3, t: number): V3 => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
const apart = (p: V3, q: V3): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const between = (p: V3, q: V3): V3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];

/** The cells stay this far inside the frame of the window, so that no ray starts exactly on its edge (m). */
const INSET = 0.001;
/** What lands nearer than this lies in the reveal of the window itself, not in the house (m). */
const NEAR = 0.05;
/** Light that lands further away than this went through the house or missed it (m). */
const FAR = 30;
/** Four corners whose light lands this near to where a flat surface would have it lie on one surface (m). */
const FLAT = 0.01;
/** A corner whose light lands this much nearer or further than the rest of its piece fell onto something else (m). */
const JUMP = 0.3;
/** How often the edge of the light is halved between a point in the light and one in the shade. */
const HALVINGS = 3;
/** Rays that cutting one cell into four costs at most. */
const RAYS_PER_CUT = 16;

/**
 * The frame in which the cells of a window are counted; undefined if its outline has no surface.
 *
 * @param index place of the source in the list
 * @param source the window or mirror
 * @param grid size of a coarse cell (m)
 * @param steps steps of the lattice along one coarse cell
 */
function paneOf(index: number, source: LightSource, grid: number, steps: number): Pane | undefined {
    const { outline } = source;
    if (outline.length < 3) {
        return undefined;
    }
    const o = outline[0];
    let eu: V3 | undefined;
    let ev: V3 | undefined;
    for (let i = 1; i + 1 < outline.length && !ev; i++) {
        const a = sub(outline[i], o);
        const n = cross(a, sub(outline[i + 1], o));
        const [la, ln] = [Math.hypot(...a), Math.hypot(...n)];
        if (la > 1e-9 && ln > 1e-9) {
            eu = [a[0] / la, a[1] / la, a[2] / la];
            ev = cross([n[0] / ln, n[1] / ln, n[2] / ln], eu);
        }
    }
    if (!eu || !ev) {
        return undefined;
    }
    const [u, v] = [eu, ev];
    const flat = outline.map(p => [dot(sub(p, o), u), dot(sub(p, o), v)] as const);
    const [xs, ys] = [flat.map(p => p[0]), flat.map(p => p[1])];
    const [x0, x1] = [Math.min(...xs) + INSET, Math.max(...xs) - INSET];
    const [y0, y1] = [Math.min(...ys) + INSET, Math.max(...ys) - INSET];
    if (x1 <= x0 || y1 <= y0) {
        return undefined;
    }
    const g = Math.max(0.01, grid);
    const nx = Math.max(1, Math.round((x1 - x0) / g));
    const ny = Math.max(1, Math.round((y1 - y0) / g));
    return {
        index,
        direction: source.direction,
        follow: source.follow,
        at: (x, y) => along(along(o, u, x), v, y),
        inside: (x, y) => {
            let hit = false;
            for (let i = 0, j = flat.length - 1; i < flat.length; j = i++) {
                const [[xi, yi], [xj, yj]] = [flat[i], flat[j]];
                if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
                    hit = !hit;
                }
            }
            return hit;
        },
        x0,
        y0,
        hx: (x1 - x0) / (nx * steps),
        hy: (y1 - y0) / (ny * steps),
        nx,
        ny,
        known: new Map(),
        crossings: new Map(),
    };
}

/**
 * Where the light of some sources lies in the house, as flat pieces that meet without a gap.
 *
 * Every source is cut into cells. A cell whose corners and middle all lie in the sun and whose light lands on one
 * flat surface is exact as it is, however large. A cell on the edge of the light - partly in the shade of the roof,
 * of a wall, of the frame of its own window - is cut into four again and again; of the smallest ones the part in the
 * light is taken, its edge searched between a corner in the light and one in the shade. A cell in which the light
 * bends from the floor onto a wall is cut further still.
 *
 * @param sources the windows or mirrors the light comes from
 * @param refine how fine
 * @returns the pieces and how many rays it took
 */
export function lightPieces(sources: readonly LightSource[], refine: Refine): { pieces: LandedPiece[]; rays: number } {
    const depth = Math.max(0, Math.round(refine.depth));
    const deepest = depth + Math.max(0, Math.round(refine.kinkDepth));
    // the middle of the smallest cell is a point of the lattice too
    const steps = 2 ** (deepest + 1);
    let rays = 0;
    const look = (pane: Pane, x: number, y: number): Sample => {
        const w = pane.at(x, y);
        let t = 0;
        let lit = pane.inside(x, y);
        if (lit) {
            rays++;
            lit = !pane.follow.blocked(w);
        }
        if (lit) {
            rays++;
            t = pane.follow.landing(w);
            lit = t > NEAR && t < FAR;
        }
        return { w, lit, t, p: lit ? along(w, pane.direction, t) : w };
    };
    const sample = (pane: Pane, i: number, j: number): Sample => {
        const key = i * (pane.ny * steps + 1) + j;
        let s = pane.known.get(key);
        if (!s) {
            s = look(pane, pane.x0 + i * pane.hx, pane.y0 + j * pane.hy);
            pane.known.set(key, s);
        }
        return s;
    };
    /**
     * The edge of a piece of light between a corner in it (`lit`) and one that is in the shade or whose light fell
     * onto something else (`dark`), as a point that lands like the one in it.
     */
    const crossing = (pane: Pane, lit: [number, number], dark: [number, number], exact: boolean): Sample => {
        const key = `${lit.join()}|${dark.join()}`;
        let found = pane.crossings.get(key);
        if (!found) {
            const from = sample(pane, ...lit);
            let [lx, ly] = [pane.x0 + lit[0] * pane.hx, pane.y0 + lit[1] * pane.hy];
            let [dx, dy] = [pane.x0 + dark[0] * pane.hx, pane.y0 + dark[1] * pane.hy];
            let t = from.t;
            for (let n = 0; exact && n < HALVINGS; n++) {
                const [mx, my] = [(lx + dx) / 2, (ly + dy) / 2];
                const middle = look(pane, mx, my);
                // a point whose light falls onto something else is beyond the edge that is searched
                if (middle.lit && Math.abs(middle.t - from.t) <= JUMP) {
                    [lx, ly, t] = [mx, my, middle.t];
                } else {
                    [dx, dy] = [mx, my];
                }
            }
            const w = pane.at((lx + dx) / 2, (ly + dy) / 2);
            found = { w, lit: true, t, p: along(w, pane.direction, t) };
            pane.crossings.set(key, found);
        }
        return found;
    };

    const out: LandedPiece[] = [];
    const emit = (pane: Pane, corners: Sample[]): void => {
        const points = corners.map(s => s.p);
        out.push({ points, y: points.reduce((sum, p) => sum + p[1], 0) / points.length, window: pane.index });
    };

    let pending: Cell[] = [];
    sources.forEach((source, index) => {
        const pane = paneOf(index, source, refine.grid, steps);
        for (let i = 0; pane && i < pane.nx; i++) {
            for (let j = 0; j < pane.ny; j++) {
                pending.push({ pane, i: i * steps, j: j * steps, size: steps, depth: 0 });
            }
        }
    });
    while (pending.length) {
        const open: { cell: Cell; at: [number, number][]; corners: Sample[]; middle: Sample; bent: boolean }[] = [];
        for (const cell of pending) {
            const { pane, i, j, size } = cell;
            const at: [number, number][] = [
                [i, j],
                [i + size, j],
                [i + size, j + size],
                [i, j + size],
            ];
            const corners = at.map(c => sample(pane, ...c));
            const middle = sample(pane, i + size / 2, j + size / 2);
            const lit = corners.filter(s => s.lit).length + (middle.lit ? 1 : 0);
            if (!lit) {
                continue;
            }
            const [a, b, c, d] = corners.map(s => s.p);
            if (lit < 5) {
                open.push({ cell, at, corners, middle, bent: false });
            } else if (apart(between(a, c), between(b, d)) < FLAT && apart(between(a, c), middle.p) < FLAT) {
                // one flat surface: the piece is exact
                emit(pane, corners);
            } else {
                open.push({ cell, at, corners, middle, bent: true });
            }
        }
        const cut = new Set(open.filter(o => o.cell.size >= 2 && o.cell.depth < (o.bent ? deepest : depth)));
        // when the rays run out, nothing is cut further: the rest is taken as fine as it got
        const room = rays + cut.size * RAYS_PER_CUT <= refine.maxRays;
        pending = [];
        for (const o of open) {
            const { cell, at, corners, middle } = o;
            if (room && cut.has(o)) {
                const half = cell.size / 2;
                for (const [di, dj] of [
                    [0, 0],
                    [half, 0],
                    [half, half],
                    [0, half],
                ]) {
                    pending.push({
                        pane: cell.pane,
                        i: cell.i + di,
                        j: cell.j + dj,
                        size: half,
                        depth: cell.depth + 1,
                    });
                }
            } else {
                // the light of a cell may lie on several things, one behind the other: a piece for each of them
                const depths: number[] = [];
                for (const s of [middle, ...corners]) {
                    if (s.lit && !depths.some(t => Math.abs(s.t - t) <= JUMP)) {
                        depths.push(s.t);
                    }
                }
                for (const t of depths) {
                    const own = (s: Sample): boolean => s.lit && Math.abs(s.t - t) <= JUMP;
                    // the part of the cell whose light lies there, its edge searched where a corner is not of it
                    const part: Sample[] = [];
                    corners.forEach((s, k) => {
                        const next = (k + 1) % 4;
                        if (own(s)) {
                            part.push(s);
                        }
                        if (own(s) !== own(corners[next])) {
                            const [lit, dark] = own(s) ? [at[k], at[next]] : [at[next], at[k]];
                            part.push(crossing(cell.pane, lit, dark, rays < refine.maxRays));
                        }
                    });
                    if (part.length >= 3) {
                        emit(cell.pane, part);
                    }
                }
            }
        }
    }
    return { pieces: out, rays };
}

/**
 * Where the light of the windows lies in the house.
 *
 * @param windows the windows of the house
 * @param inwards unit vector from the sun into the house
 * @param follow how the light is followed
 * @param refine how fine
 */
export function sunPieces(
    windows: readonly { outline: readonly V3[] }[],
    inwards: V3,
    follow: Follow,
    refine: Refine,
): { pieces: LandedPiece[]; rays: number } {
    return lightPieces(
        windows.map(w => ({ outline: w.outline, direction: inwards, follow })),
        refine,
    );
}

/** What of a mirror is needed to follow the light it throws on. */
export type MirrorPane = {
    /** its middle */
    o: V3;
    /** unit vectors along its width and its height, and the one it looks to */
    eu: V3;
    ev: V3;
    n: V3;
    w: number;
    h: number;
};

/** A mirror throws its light from this far before its glass (m). */
const BEFORE_GLASS = 0.001;

/**
 * How far a ray goes until it meets a mirror from either side; Infinity if it misses it.
 *
 * @param mirror the mirror
 * @param origin where the ray starts
 * @param direction unit vector it goes on with
 */
export function mirrorHit(mirror: MirrorPane, origin: V3, direction: V3): number {
    const towards = dot(direction, mirror.n);
    if (Math.abs(towards) < 1e-9) {
        return Infinity;
    }
    const t = dot(sub(mirror.o, origin), mirror.n) / towards;
    if (t <= 1e-6) {
        return Infinity;
    }
    const at = sub(along(origin, direction, t), mirror.o);
    return Math.abs(dot(at, mirror.eu)) <= mirror.w / 2 && Math.abs(dot(at, mirror.ev)) <= mirror.h / 2 ? t : Infinity;
}

/**
 * The mirrors as sources of light: each one the sun stands in front of throws it on once, to the first thing in its
 * way. Light that meets another mirror ends there - no mirror in a mirror.
 *
 * @param mirrors the mirrors that are followed
 * @param toSun unit vector towards the sun
 * @param sees whether the sun reaches a point
 * @param lands how far light goes on from a point in a direction until it lands in the house (m)
 */
export function mirrorSources(
    mirrors: readonly MirrorPane[],
    toSun: V3,
    sees: (p: V3) => boolean,
    lands: (p: V3, direction: V3) => number,
): LightSource[] {
    const out: LightSource[] = [];
    for (const mirror of mirrors) {
        const facing = dot(toSun, mirror.n);
        if (facing <= 1e-6) {
            // the sun stands behind it
            continue;
        }
        const { n } = mirror;
        const direction: V3 = [
            2 * facing * n[0] - toSun[0],
            2 * facing * n[1] - toSun[1],
            2 * facing * n[2] - toSun[2],
        ];
        const corner = (u: number, v: number): V3 =>
            along(
                along(along(mirror.o, mirror.eu, (u * mirror.w) / 2), mirror.ev, (v * mirror.h) / 2),
                n,
                BEFORE_GLASS,
            );
        const others = mirrors.filter(m => m !== mirror);
        out.push({
            outline: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)],
            direction,
            follow: {
                blocked: p => !sees(p),
                landing: p => {
                    const t = lands(p, direction);
                    return others.some(m => mirrorHit(m, p, direction) < t) ? Infinity : t;
                },
            },
        });
    }
    return out;
}

/**
 * The pieces the sun lies on, sorted by the floor they are on.
 *
 * @param pieces what lightPieces found
 * @param floors the floors of the house
 */
export function piecesByFloor(
    pieces: readonly LandedPiece[],
    floors: readonly FloorLevel[],
): Record<string, PatchPiece[]> {
    const out: Record<string, PatchPiece[]> = {};
    for (const piece of pieces) {
        const floor = floorAt(floors, piece.y);
        if (floor !== undefined) {
            (out[floor] ??= []).push(piece.points);
        }
    }
    return out;
}
