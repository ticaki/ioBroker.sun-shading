/**
 * A house without home3d: the user draws walls, puts windows into them and adds slabs (a ceiling, a canopy, a
 * balcony) with their heights. It becomes the same bodies as a plan of home3d, on one floor at the ground.
 */

import type { Building, Vec2 } from './home3d/model';
import { buildScene, type Scene, type SceneOptions } from './scene';

/** Id of the one floor a plan of the user has; its zones and mirrors stand on it. */
export const OWN_FLOOR = 'own';

export type OwnWall = {
    id: string;
    /** its middle line in the plan: x to the right, z downwards (m) */
    a: Vec2;
    b: Vec2;
    /** m */
    thickness: number;
    /** m; null = the height of the plan */
    height: number | null;
};

export type OwnWindow = {
    id: string;
    name: string;
    /** id of the wall it sits in */
    wall: string;
    /** distance of its middle from the start of the wall (m) */
    offset: number;
    width: number;
    /** lower edge above the floor and its height (m) */
    sill: number;
    height: number;
};

/** A flat body over a polygon: a ceiling, a roof, a canopy, a balcony, the house next door. */
export type OwnSlab = {
    id: string;
    name: string;
    points: Vec2[];
    /** lower and upper face above the floor (m) */
    bottom: number;
    top: number;
};

export type OwnPlan = {
    /** direction of north in the plan, degrees clockwise from "up" */
    north: number;
    /** height of the walls that have none of their own (m) */
    height: number;
    walls: OwnWall[];
    windows: OwnWindow[];
    slabs: OwnSlab[];
};

export const EMPTY_PLAN: OwnPlan = { north: 0, height: 2.5, walls: [], windows: [], slabs: [] };

type Json = Record<string, unknown>;
const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 200) : '');

function number(v: unknown, fallback: number, min = -1000, max = 1000): number {
    const n = typeof v === 'string' && v.trim() ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function point(v: unknown): Vec2 | null {
    if (!Array.isArray(v) || v.length < 2) {
        return null;
    }
    const p: Vec2 = [number(v[0], NaN), number(v[1], NaN)];
    return Number.isFinite(p[0]) && Number.isFinite(p[1]) ? p : null;
}

/**
 * Gives every entry an id of its own.
 *
 * @param wanted the id it has, may be empty
 * @param prefix what it is, for an id made up
 * @param used ids already taken; the new one is added
 */
function unique(wanted: string, prefix: string, used: Set<string>): string {
    let id = wanted || `${prefix}1`;
    for (let i = 2; used.has(id); i++) {
        id = `${wanted || prefix}${i}`;
    }
    used.add(id);
    return id;
}

/**
 * A plan of the user as it is stored, checked: what has no size or hangs in the air is left out.
 *
 * @param v what is stored
 */
export function readOwnPlan(v: unknown): OwnPlan {
    const p = isRecord(v) ? v : {};
    const used = new Set<string>();
    const walls: OwnWall[] = [];
    for (const w of Array.isArray(p.walls) ? p.walls.filter(isRecord) : []) {
        const a = point(w.a);
        const b = point(w.b);
        if (!a || !b || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) {
            continue;
        }
        const height =
            w.height === null || w.height === undefined || w.height === '' ? null : number(w.height, 0, 0, 100);
        walls.push({
            id: unique(text(w.id), 'wall', used),
            a,
            b,
            thickness: number(w.thickness, 0.2, 0.01, 5),
            height,
        });
    }
    const windows: OwnWindow[] = [];
    for (const w of Array.isArray(p.windows) ? p.windows.filter(isRecord) : []) {
        const width = number(w.width, 0, 0, 100);
        const height = number(w.height, 0, 0, 100);
        if (!(width > 0) || !(height > 0) || !walls.some(x => x.id === text(w.wall))) {
            continue;
        }
        const id = unique(text(w.id), 'window', used);
        windows.push({
            id,
            name: text(w.name) || id,
            wall: text(w.wall),
            offset: number(w.offset, 0),
            width,
            sill: number(w.sill, 0, 0, 100),
            height,
        });
    }
    const slabs: OwnSlab[] = [];
    for (const s of Array.isArray(p.slabs) ? p.slabs.filter(isRecord) : []) {
        const points = (Array.isArray(s.points) ? s.points : []).map(point).filter(q => q !== null);
        const bottom = number(s.bottom, 0);
        const top = number(s.top, bottom);
        if (points.length < 3 || top === bottom) {
            continue;
        }
        const id = unique(text(s.id), 'slab', used);
        slabs.push({ id, name: text(s.name) || id, points, bottom: Math.min(bottom, top), top: Math.max(bottom, top) });
    }
    return { north: number(p.north, 0, -360, 360), height: number(p.height, 2.5, 0.5, 100), walls, windows, slabs };
}

/**
 * A plan of the user as a building in the format of home3d: its walls as walls standing on their own.
 *
 * @param plan the plan
 */
export function ownBuilding(plan: OwnPlan): Building {
    // the floor must be as high as its highest wall, a wall cannot stand out of its floor
    const height = Math.max(plan.height, ...plan.walls.map(w => w.height ?? 0));
    return {
        floors: [
            {
                id: OWN_FLOOR,
                name: '',
                elevation: 0,
                height,
                rooms: [],
                openings: plan.windows.map(w => ({
                    id: w.id,
                    name: w.name,
                    room_id: '',
                    edge: 0,
                    offset: w.offset,
                    wall: w.wall,
                    width: w.width,
                    type: 'window',
                    sill: w.sill,
                    height: w.height,
                })),
                furniture: [],
                outdoor: [],
                walls: plan.walls.map(w => ({
                    id: w.id,
                    a: w.a,
                    b: w.b,
                    thickness: w.thickness,
                    height: w.height ?? plan.height,
                })),
            },
        ],
        settings: {
            wall_exterior: 0.3,
            wall_interior: 0.1,
            north: plan.north,
            roof: { type: 'none', pitch: 0, overhang: 0 },
        },
    };
}

/**
 * The house of a plan of the user as bodies.
 *
 * @param plan the plan
 * @param options as for a plan of home3d; the ceiling and the roof are what the user drew as slabs
 */
export function buildOwnScene(plan: OwnPlan, options: Partial<SceneOptions> = {}): Scene {
    const scene = buildScene(ownBuilding(plan), options);
    // a floor without rooms is no floor for buildScene: the zones need it
    scene.floors = [{ id: OWN_FLOOR, name: '', elevation: 0, height: plan.height, rooms: [] }];
    for (const slab of plan.slabs) {
        let x0 = Infinity;
        let z0 = Infinity;
        let x1 = -Infinity;
        let z1 = -Infinity;
        for (const [x, z] of slab.points) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            z0 = Math.min(z0, z);
            z1 = Math.max(z1, z);
        }
        scene.prisms.push({
            kind: 'slab',
            id: slab.id,
            floor: OWN_FLOOR,
            footprint: slab.points,
            y0: slab.bottom,
            y1: slab.top,
            box: [x0, z0, x1, z1],
        });
    }
    return scene;
}
