/**
 * Reads a project file of home3d (data.json): checks what this adapter uses of it and takes nothing over unchecked.
 * The format is internal to home3d and may change.
 */

import type {
    Building,
    Floor,
    FreeWall,
    Furniture,
    Opening,
    OutdoorArea,
    Room,
    RoofSection,
    RoofWindow,
    Vec2,
    WallHeight,
} from './home3d/model';

type Json = Record<string, unknown>;

const MAX_ITEMS = 5000;
const MAX_SIZE = 2000;

export class PlanError extends Error {}

const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function fail(text: string): never {
    throw new PlanError(text);
}

function record(v: unknown, what: string): Json {
    return isRecord(v) ? v : fail(`${what} is missing`);
}

function list(v: unknown, what: string): unknown[] {
    if (v === undefined || v === null) {
        return [];
    }
    return Array.isArray(v) && v.length <= MAX_ITEMS ? v : fail(`${what} is no list or too long`);
}

function num(v: unknown, what: string, min = -MAX_SIZE, max = MAX_SIZE): number {
    return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fail(`${what} is no valid number`);
}

function optNum(v: unknown, what: string, min = -MAX_SIZE, max = MAX_SIZE): number | null {
    return v === undefined || v === null ? null : num(v, what, min, max);
}

function str(v: unknown, what: string): string {
    return typeof v === 'string' && v ? v.slice(0, 200) : fail(`${what} is missing`);
}

function optStr(v: unknown): string | null {
    return typeof v === 'string' && v ? v.slice(0, 200) : null;
}

function point(v: unknown, what: string): Vec2 {
    return Array.isArray(v) && v.length >= 2 ? [num(v[0], what), num(v[1], what)] : fail(`${what} is no point`);
}

function points(v: unknown, what: string): Vec2[] {
    return list(v, what).map(p => point(p, what));
}

/**
 * A list with a number or nothing per edge.
 *
 * @param v what was read
 * @param what what it is, for the message
 */
function perEdge(v: unknown, what: string): (number | null)[] | undefined {
    return Array.isArray(v) ? v.map(x => optNum(x, what, 0)) : undefined;
}

function room(v: unknown): Room {
    const r = record(v, 'room');
    const id = str(r.id, 'id of a room');
    const what = `room ${id}`;
    const heights = Array.isArray(r.wall_heights)
        ? r.wall_heights.map((h): WallHeight =>
              Array.isArray(h) ? h.map(x => optNum(x, what, 0)) : optNum(h, what, 0),
          )
        : undefined;
    const slopes = Array.isArray(r.wall_slopes)
        ? r.wall_slopes.map((s): [number, number] | null =>
              Array.isArray(s) && s.length === 2 ? [num(s[0], what, 0), num(s[1], what, 0)] : null,
          )
        : undefined;
    const splits = Array.isArray(r.wall_splits)
        ? r.wall_splits.map(s => (Array.isArray(s) ? s.map(x => num(x, what, 0)) : null))
        : undefined;
    return {
        id,
        name: optStr(r.name) ?? id,
        area_id: optStr(r.area_id),
        points: points(r.points, what),
        wall_heights: heights,
        wall_slopes: slopes,
        wall_splits: splits,
        ceiling_height: optNum(r.ceiling_height, what, 0),
        wall_thickness: perEdge(r.wall_thickness, what),
    };
}

function opening(v: unknown): Opening {
    const o = record(v, 'opening');
    const id = str(o.id, 'id of an opening');
    const what = `opening ${id}`;
    const type = o.type === 'window' || o.type === 'garage' ? o.type : 'door';
    return {
        id,
        room_id: str(o.room_id, `room of ${what}`),
        edge: num(o.edge ?? 0, `edge of ${what}`, 0, MAX_ITEMS),
        offset: num(o.offset, `offset of ${what}`),
        wall: optStr(o.wall),
        width: num(o.width, `width of ${what}`, 0),
        type,
        sill: optNum(o.sill, `sill of ${what}`) ?? 0,
        height: optNum(o.height, `height of ${what}`, 0) ?? (type === 'window' ? 1.2 : 2),
        hinge: o.hinge === 'right' ? 'right' : 'left',
        leaves: o.leaves === 2 ? 2 : 1,
        swing: o.swing === 'out' ? 'out' : 'in',
        style: optStr(o.style),
        sidelight_hinge: o.sidelight_hinge === true,
        sidelight_width: optNum(o.sidelight_width, `sidelight of ${what}`, 0),
        sidelight_width2: optNum(o.sidelight_width2, `sidelight of ${what}`, 0),
        cover: optStr(o.cover),
        name: optStr(o.name),
    };
}

function freeWall(v: unknown): FreeWall {
    const w = record(v, 'wall');
    const id = str(w.id, 'id of a wall');
    const slope = Array.isArray(w.slope) && w.slope.length === 2 ? w.slope : null;
    return {
        id,
        a: point(w.a, `wall ${id}`),
        b: point(w.b, `wall ${id}`),
        thickness: optNum(w.thickness, `wall ${id}`, 0),
        height: optNum(w.height, `wall ${id}`, 0),
        slope: slope ? [num(slope[0], `wall ${id}`, 0), num(slope[1], `wall ${id}`, 0)] : null,
    };
}

/**
 * Furniture is only drawn: a piece that cannot be read is left out.
 *
 * @param v what was read
 */
function furniture(v: unknown): Furniture | null {
    try {
        const f = record(v, 'furniture');
        const id = str(f.id, 'id');
        return {
            id,
            type: optStr(f.type) ?? '',
            name: optStr(f.name),
            x: num(f.x, id),
            z: num(f.z, id),
            rotation: optNum(f.rotation, id, -36000, 36000) ?? 0,
            w: num(f.w, id, 0),
            d: num(f.d, id, 0),
            h: num(f.h, id, 0),
            mount_y: optNum(f.mount_y, id),
        };
    } catch {
        return null;
    }
}

function outdoor(v: unknown): OutdoorArea {
    const a = record(v, 'outdoor area');
    const id = str(a.id, 'id of an outdoor area');
    return {
        id,
        type: optStr(a.type) ?? '',
        name: optStr(a.name),
        points: points(a.points, `outdoor area ${id}`),
        height: optNum(a.height, `outdoor area ${id}`, 0),
        offset: optNum(a.offset, `outdoor area ${id}`),
        open: a.open === true,
    };
}

function floor(v: unknown): Floor {
    const f = record(v, 'floor');
    const id = str(f.id, 'id of a floor');
    return {
        id,
        name: optStr(f.name) ?? id,
        elevation: optNum(f.elevation, `elevation of floor ${id}`) ?? 0,
        height: optNum(f.height, `height of floor ${id}`, 0.5, 50) ?? 2.5,
        rooms: list(f.rooms, `rooms of floor ${id}`).map(room),
        openings: list(f.openings, `openings of floor ${id}`).map(opening),
        furniture: list(f.furniture, `furniture of floor ${id}`)
            .map(furniture)
            .filter(x => x !== null),
        outdoor: list(f.outdoor, `outdoor areas of floor ${id}`).map(outdoor),
        walls: list(f.walls, `walls of floor ${id}`).map(freeWall),
    };
}

const SHAPES = ['gable', 'hip', 'halfhip', 'pyramid', 'mansard', 'pent', 'flat', 'parapet'] as const;
const ENDS = ['gable', 'hip', 'halfhip'] as const;

function section(v: unknown): RoofSection {
    const s = record(v, 'roof section');
    const id = str(s.id, 'id of a roof section');
    const what = `roof section ${id}`;
    const shape = SHAPES.find(x => x === s.shape) ?? fail(`${what} has an unknown shape`);
    const end = (e: unknown): RoofSection['end_u0'] => ENDS.find(x => x === e) ?? null;
    const pts = Array.isArray(s.points) && s.points.length >= 3 ? points(s.points, what) : null;
    return {
        id,
        x0: num(s.x0, what),
        z0: num(s.z0, what),
        x1: num(s.x1, what),
        z1: num(s.z1, what),
        shape,
        axis: s.axis === 'z' ? 'z' : 'x',
        eave_a: num(s.eave_a, what),
        eave_b: num(s.eave_b ?? s.eave_a, what),
        pitch_a: num(s.pitch_a, what, 0, 90),
        pitch_b: num(s.pitch_b ?? s.pitch_a, what, 0, 90),
        base: num(s.base ?? s.eave_a, what),
        overhang: optNum(s.overhang, what, 0),
        overhang_sides: Array.isArray(s.overhang_sides) ? s.overhang_sides.map(x => optNum(x, what, 0)) : null,
        flip: s.flip === true,
        points: pts,
        dormer: s.dormer === true,
        open: s.open === true,
        end_u0: end(s.end_u0),
        end_u1: end(s.end_u1),
        rotation: optNum(s.rotation, what, -36000, 36000),
        pivot: Array.isArray(s.pivot) ? point(s.pivot, what) : null,
    };
}

function roofWindow(v: unknown): RoofWindow {
    const w = record(v, 'roof window');
    const id = str(w.id, 'id of a roof window');
    return {
        id,
        face: str(w.face, `face of roof window ${id}`),
        u: num(w.u, `roof window ${id}`),
        v: num(w.v, `roof window ${id}`),
        w: optNum(w.w, `roof window ${id}`, 0),
        h: optNum(w.h, `roof window ${id}`, 0),
        cover: optStr(w.cover),
        name: optStr(w.name),
    };
}

/**
 * The plans of a project file: id and name.
 *
 * @param data content of the project file of home3d
 */
export function planChoices(data: unknown): { id: string; name: string }[] {
    const plans = isRecord(data) && isRecord(data.plans) ? data.plans : {};
    return Object.keys(plans)
        .filter(id => isRecord(plans[id]) && isRecord(plans[id].building))
        .map(id => ({ id, name: optStr((plans[id] as Json).name) ?? id }));
}

/**
 * The building of a plan.
 *
 * @param data content of the project file of home3d
 * @param plan id of the plan; empty = the first one
 */
export function readBuilding(data: unknown, plan?: string): Building {
    const choices = planChoices(data);
    const id = plan && choices.some(c => c.id === plan) ? plan : choices[0]?.id;
    if (!id) {
        return fail(plan ? `plan ${plan} is not in the file` : 'the file has no plan');
    }
    const b = record(record(record(data, 'file').plans, 'plans')[id], 'plan').building as Json;
    const settings = record(b.settings, 'settings');
    const roof = isRecord(settings.roof) ? settings.roof : {};
    const type = roof.type === 'flat' || roof.type === 'gable' || roof.type === 'custom' ? roof.type : 'none';
    return {
        floors: list(b.floors, 'floors').map(floor),
        settings: {
            wall_exterior: optNum(settings.wall_exterior, 'thickness of the outer walls', 0.01, 5) ?? 0.24,
            wall_interior: optNum(settings.wall_interior, 'thickness of the inner walls', 0.01, 5) ?? 0.12,
            north: optNum(settings.north, 'north', -36000, 36000) ?? 0,
            roof: {
                type,
                pitch: optNum(roof.pitch, 'pitch of the roof', 0, 90) ?? 35,
                overhang: optNum(roof.overhang, 'overhang of the roof', 0, 20) ?? 0,
                ridge: roof.ridge === 'short' ? 'short' : null,
                sections: list(roof.sections, 'roof sections').map(section),
                windows: list(roof.windows, 'roof windows').map(roofWindow),
            },
        },
    };
}

/** How a blind is moved, as home3d has it for an entity. */
export type CoverLink = {
    entity: string;
    name: string;
    /** state the position is written to */
    set?: string;
    /** state the position is read from */
    actual?: string;
};

/**
 * The blinds of a project file: for each entity of a cover the states behind it.
 *
 * @param data content of the project file of home3d
 */
export function readCovers(data: unknown): CoverLink[] {
    const out: CoverLink[] = [];
    for (const m of isRecord(data) && Array.isArray(data.mappings) ? data.mappings : []) {
        if (!isRecord(m) || typeof m.entity_id !== 'string' || !m.entity_id.startsWith('cover.')) {
            continue;
        }
        const first = (v: unknown): string | undefined => {
            const a = Array.isArray(v) && isRecord(v[0]) ? v[0].id : isRecord(v) ? v.id : undefined;
            return typeof a === 'string' && a ? a : undefined;
        };
        const actions = isRecord(m.actions) ? m.actions : {};
        const attributes = isRecord(m.attributes) ? m.attributes : {};
        out.push({
            entity: m.entity_id,
            name: optStr(m.name) ?? m.entity_id,
            set: first(actions.set_cover_position),
            actual: first(attributes.current_position) ?? (typeof m.state === 'string' ? m.state : undefined),
        });
    }
    return out;
}
