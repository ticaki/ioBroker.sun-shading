/**
 * Pure helpers for drawing a plan of one's own: snapping, finding what is under the mouse, and the plan with one thing
 * added, moved or taken out. No React.
 */

import type { OwnPlan, OwnSlab, OwnWall, OwnWindow } from '../../src/lib/own-plan';
import { alongSegment, pointInPolygon, roundCm, type Point } from './plan-geometry.ts';

/** Distance of the points the mouse snaps to (m). */
export const GRID = 0.1;

export type OwnKind = 'wall' | 'window' | 'slab';
export type OwnPick = { kind: OwnKind; id: string };

/** What a new window and a new wall start with (m). */
export const NEW_WINDOW = { width: 1.2, sill: 0.9, height: 1.2 };
export const NEW_WALL = { thickness: 0.3 };

/**
 * A point of the plan where the mouse means it: the end of a wall if one is near, else the nearest point of the grid.
 *
 * @param plan the plan
 * @param p where the mouse is
 * @param reach how near an end of a wall must be to take it (m)
 * @param skip id of a wall whose own ends do not count (the one that is being moved)
 */
export function snap(plan: Pick<OwnPlan, 'walls'>, p: Point, reach: number, skip?: string): Point {
    let best: Point | null = null;
    let distance = reach;
    for (const wall of plan.walls) {
        if (wall.id === skip) {
            continue;
        }
        for (const end of [wall.a, wall.b]) {
            const d = Math.hypot(end[0] - p[0], end[1] - p[1]);
            if (d <= distance) {
                best = [end[0], end[1]];
                distance = d;
            }
        }
    }
    return best ?? [roundCm(Math.round(p[0] / GRID) * GRID), roundCm(Math.round(p[1] / GRID) * GRID)];
}

/**
 * The wall under the mouse and where along it.
 *
 * @param plan the plan
 * @param p where the mouse is
 * @param reach how far beside the face of a wall still counts (m)
 */
export function hitWall(plan: Pick<OwnPlan, 'walls'>, p: Point, reach: number): { wall: OwnWall; s: number } | null {
    let best: { wall: OwnWall; s: number } | null = null;
    let distance = Infinity;
    for (const wall of plan.walls) {
        const hit = alongSegment(wall.a, wall.b, p);
        if (hit.distance <= wall.thickness / 2 + reach && hit.distance < distance) {
            best = { wall, s: hit.s };
            distance = hit.distance;
        }
    }
    return best;
}

function wallLength(wall: Pick<OwnWall, 'a' | 'b'>): number {
    return Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
}

/**
 * Where the middle of a window may be so that all of it stays in its wall.
 *
 * @param wall the wall
 * @param width width of the window
 * @param s where the mouse wants its middle, from the start of the wall
 */
export function windowOffset(wall: Pick<OwnWall, 'a' | 'b'>, width: number, s: number): number {
    const length = wallLength(wall);
    const half = Math.min(width, length) / 2;
    return roundCm(Math.max(half, Math.min(length - half, s)));
}

/** The two ends of a window in the plan; null if its wall is gone. */
export function windowEnds(plan: Pick<OwnPlan, 'walls'>, window: OwnWindow): [Point, Point] | null {
    const wall = plan.walls.find(w => w.id === window.wall);
    const length = wall ? wallLength(wall) : 0;
    if (!wall || length < 1e-9) {
        return null;
    }
    const at = (s: number): Point => [
        wall.a[0] + ((wall.b[0] - wall.a[0]) * s) / length,
        wall.a[1] + ((wall.b[1] - wall.a[1]) * s) / length,
    ];
    return [at(window.offset - window.width / 2), at(window.offset + window.width / 2)];
}

/**
 * What of the plan is under the mouse: a window before its wall, a wall before a slab under it.
 *
 * @param plan the plan
 * @param p where the mouse is
 * @param reach how far beside still counts (m)
 */
export function pickOwn(plan: OwnPlan, p: Point, reach: number): OwnPick | null {
    const wall = hitWall(plan, p, reach);
    if (wall) {
        const window = plan.windows.find(
            w => w.wall === wall.wall.id && Math.abs(wall.s - w.offset) <= w.width / 2 + reach,
        );
        return window ? { kind: 'window', id: window.id } : { kind: 'wall', id: wall.wall.id };
    }
    // the smallest one: a canopy over a part of a ceiling can still be taken
    const slab = plan.slabs.filter(s => pointInPolygon(p, s.points)).sort((a, b) => area(a.points) - area(b.points))[0];
    return slab ? { kind: 'slab', id: slab.id } : null;
}

function area(points: readonly Point[]): number {
    let a = 0;
    for (let i = 0; i < points.length; i++) {
        const [x0, z0] = points[i];
        const [x1, z1] = points[(i + 1) % points.length];
        a += x0 * z1 - x1 * z0;
    }
    return Math.abs(a / 2);
}

/** An id of this kind that nothing in the plan has yet: wall1, wall2 … */
export function freeId(plan: OwnPlan, kind: OwnKind): string {
    const used = new Set([...plan.walls, ...plan.windows, ...plan.slabs].map(x => x.id));
    for (let n = 1; ; n++) {
        if (!used.has(`${kind}${n}`)) {
            return `${kind}${n}`;
        }
    }
}

/**
 * The plan with a new wall, and its id. Unchanged if the wall is too short to be meant.
 *
 * @param plan the plan
 * @param a start of the wall
 * @param b end of the wall
 */
export function addWall(plan: OwnPlan, a: Point, b: Point): { plan: OwnPlan; id?: string } {
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < GRID) {
        return { plan };
    }
    const id = freeId(plan, 'wall');
    return { plan: { ...plan, walls: [...plan.walls, { id, a, b, thickness: NEW_WALL.thickness, height: null }] }, id };
}

/**
 * The plan with a new window in a wall, and its id.
 *
 * @param plan the plan
 * @param wallId the wall it is put into
 * @param s where its middle shall be, from the start of the wall
 */
export function addWindow(plan: OwnPlan, wallId: string, s: number): { plan: OwnPlan; id?: string } {
    const wall = plan.walls.find(w => w.id === wallId);
    if (!wall) {
        return { plan };
    }
    const id = freeId(plan, 'window');
    const width = roundCm(Math.min(NEW_WINDOW.width, wallLength(wall)));
    const window: OwnWindow = {
        id,
        name: id,
        wall: wallId,
        offset: windowOffset(wall, width, s),
        width,
        sill: NEW_WINDOW.sill,
        height: NEW_WINDOW.height,
    };
    return { plan: { ...plan, windows: [...plan.windows, window] }, id };
}

/**
 * The plan with a new slab at the height of a ceiling, and its id. Unchanged with fewer than three corners.
 *
 * @param plan the plan
 * @param points its corners
 */
export function addSlab(plan: OwnPlan, points: readonly Point[]): { plan: OwnPlan; id?: string } {
    if (points.length < 3 || area(points) < GRID * GRID) {
        return { plan };
    }
    const id = freeId(plan, 'slab');
    const slab: OwnSlab = {
        id,
        name: id,
        points: points.map(p => [p[0], p[1]]),
        bottom: plan.height,
        top: plan.height + 0.2,
    };
    return { plan: { ...plan, slabs: [...plan.slabs, slab] }, id };
}

const moved = (p: Point, dx: number, dz: number): Point => [roundCm(p[0] + dx), roundCm(p[1] + dz)];

/**
 * The plan with a wall or a slab moved as a whole; a window slides along its wall instead, see slideWindow.
 *
 * @param plan the plan as it was when the mouse took it
 * @param pick what is moved
 * @param dx how far to the right (m)
 * @param dz how far downwards (m)
 */
export function moveOwn(plan: OwnPlan, pick: OwnPick, dx: number, dz: number): OwnPlan {
    if (pick.kind === 'wall') {
        return {
            ...plan,
            walls: plan.walls.map(w => (w.id === pick.id ? { ...w, a: moved(w.a, dx, dz), b: moved(w.b, dx, dz) } : w)),
        };
    }
    if (pick.kind === 'slab') {
        return {
            ...plan,
            slabs: plan.slabs.map(s => (s.id === pick.id ? { ...s, points: s.points.map(p => moved(p, dx, dz)) } : s)),
        };
    }
    return plan;
}

/**
 * The plan with one end of a wall somewhere else. Its windows stay as far from its start as they fit.
 *
 * @param plan the plan
 * @param id the wall
 * @param end which end
 * @param p where it goes
 */
export function moveWallEnd(plan: OwnPlan, id: string, end: 'a' | 'b', p: Point): OwnPlan {
    const wall = plan.walls.find(w => w.id === id);
    if (!wall) {
        return plan;
    }
    const next = { ...wall, [end]: p };
    if (wallLength(next) < GRID) {
        return plan;
    }
    return {
        ...plan,
        walls: plan.walls.map(w => (w.id === id ? next : w)),
        windows: plan.windows.map(w => (w.wall === id ? { ...w, offset: windowOffset(next, w.width, w.offset) } : w)),
    };
}

/**
 * The plan with a corner of a slab somewhere else.
 *
 * @param plan the plan
 * @param id the slab
 * @param index which corner
 * @param p where it goes
 */
export function moveSlabPoint(plan: OwnPlan, id: string, index: number, p: Point): OwnPlan {
    return {
        ...plan,
        slabs: plan.slabs.map(s => (s.id === id ? { ...s, points: s.points.map((q, i) => (i === index ? p : q)) } : s)),
    };
}

/**
 * The plan with a window slid along its wall to where the mouse is.
 *
 * @param plan the plan
 * @param id the window
 * @param p where the mouse is
 */
export function slideWindow(plan: OwnPlan, id: string, p: Point): OwnPlan {
    const window = plan.windows.find(w => w.id === id);
    const wall = window && plan.walls.find(w => w.id === window.wall);
    if (!window || !wall) {
        return plan;
    }
    const offset = windowOffset(wall, window.width, alongSegment(wall.a, wall.b, p).s);
    return { ...plan, windows: plan.windows.map(w => (w.id === id ? { ...w, offset } : w)) };
}

/**
 * The plan with one thing changed in its form. A window is kept inside its wall.
 *
 * @param plan the plan
 * @param pick what changes
 * @param patch the new values
 */
export function changeOwn(
    plan: OwnPlan,
    pick: OwnPick,
    patch: Partial<OwnWall> | Partial<OwnWindow> | Partial<OwnSlab>,
): OwnPlan {
    if (pick.kind === 'wall') {
        return {
            ...plan,
            walls: plan.walls.map(w => (w.id === pick.id ? { ...w, ...(patch as Partial<OwnWall>) } : w)),
        };
    }
    if (pick.kind === 'slab') {
        return {
            ...plan,
            slabs: plan.slabs.map(s => (s.id === pick.id ? { ...s, ...(patch as Partial<OwnSlab>) } : s)),
        };
    }
    return {
        ...plan,
        windows: plan.windows.map(w => {
            if (w.id !== pick.id) {
                return w;
            }
            const next = { ...w, ...(patch as Partial<OwnWindow>) };
            const wall = plan.walls.find(x => x.id === next.wall);
            return wall ? { ...next, offset: windowOffset(wall, next.width, next.offset) } : next;
        }),
    };
}

/**
 * The plan without one thing. A wall takes its windows with it.
 *
 * @param plan the plan
 * @param pick what is taken out
 */
export function removeOwn(plan: OwnPlan, pick: OwnPick): OwnPlan {
    if (pick.kind === 'wall') {
        return {
            ...plan,
            walls: plan.walls.filter(w => w.id !== pick.id),
            windows: plan.windows.filter(w => w.wall !== pick.id),
        };
    }
    if (pick.kind === 'window') {
        return { ...plan, windows: plan.windows.filter(w => w.id !== pick.id) };
    }
    return { ...plan, slabs: plan.slabs.filter(s => s.id !== pick.id) };
}
