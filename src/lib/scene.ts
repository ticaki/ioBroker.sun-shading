/**
 * The house as bodies a ray of the sun can hit: built from a plan of home3d with the wall and roof geometry of home3d
 * itself, so that it is the house home3d draws. Pure logic without adapter dependencies.
 *
 * Coordinates: x to the right in the plan, y upwards (m above the ground floor), z downwards in the plan.
 */

import type { Building, Floor, FreeWall, Room, RoofSection, Vec2 } from './home3d/model';
import { doorStyle, pointInPolygon, signedArea } from './home3d/model';
import { doorLeaf, type DoorLeaf } from './doors';
import { generateWalls, locateOpening, openingHost, slopeTop, type Wall } from './home3d/walls';
import {
    coversIn,
    crossAsWing,
    cutHole,
    cutUnder,
    dormerHoles,
    dormerParent,
    effectiveDormer,
    offsetPolygon,
    roofUnderAt,
    sectionAbove,
    sectionCovers,
    sectionCutsBelow,
    sectionFloor,
    sectionFrame,
    sectionGeometry,
    sectionHeightAt,
    sectionOverhang,
    sectionPolygon,
    sectionProfile,
    sectionUV,
    sectionsCut,
    turnedDormer,
    wingJunction,
    wingSection,
    type Q,
    type SectionOverhang,
} from './home3d/roof-sections';
import type { V3 } from './sun';

export type HoleKind = 'window' | 'door' | 'passage' | 'garage';

/** An opening through a wall, in the wall's own frame: s along its axis from its start, y above the ground floor. */
export type WallHole = {
    key: string;
    /** a door of glass in an outer wall is a window, between two rooms it is a passage: the sun shines through it */
    kind: HoleKind;
    s0: number;
    s1: number;
    y0: number;
    y1: number;
    /** what stands in the opening of a door while it is shut */
    leaf?: DoorLeaf;
};

/** What a wall needs beyond its footprint: where its top is and where it is open. */
export type WallShape = {
    a: Vec2;
    /** unit vector along the wall */
    ax: Vec2;
    /** s of the first column of `top` and the distance between columns */
    s0: number;
    step: number;
    /** distance of the rows of `top` from the line a-b to the left */
    rows: number[];
    /** height of the top above the ground floor at [row][column] */
    top: number[][];
    holes: WallHole[];
    exterior: boolean;
};

export type PrismKind =
    | 'wall'
    | 'floor'
    | 'ceiling'
    | 'roof'
    | 'balcony'
    | 'railing'
    | 'hedge'
    | 'slab'
    /** a box the user put into the house, see obstacles.ts */
    | 'obstacle';

/** An upright body over a polygon of the plan. */
export type Prism = {
    kind: PrismKind;
    id: string;
    floor?: string;
    footprint: Vec2[];
    y0: number;
    /** highest point */
    y1: number;
    wall?: WallShape;
    /** a ceiling under a roof: only there where the roof is above it (absolute height of the roof's underside) */
    under?: (x: number, z: number) => number | null;
    /** x0, z0, x1, z1 */
    box: [number, number, number, number];
};

export type PanelHole = { key: string; pts: Vec2[] };

/** A flat piece of roof or gable: a polygon in a plane, `thickness` thick against its normal. */
export type Panel = {
    kind: 'roof' | 'gable';
    id: string;
    o: V3;
    eu: V3;
    ev: V3;
    n: V3;
    /** corners in the plane: o + eu * p[0] + ev * p[1] */
    pts: Vec2[];
    thickness: number;
    holes: PanelHole[];
    /** x0, y0, z0, x1, y1, z1 */
    box: [number, number, number, number, number, number];
};

export type SceneWindow = {
    /** "<floor id>/<opening id>" or "roof/<roof window id>" */
    key: string;
    id: string;
    name: string;
    floor?: string;
    room?: string;
    roomName?: string;
    roof: boolean;
    exterior: boolean;
    /** entity of the blind in home3d, if one is set */
    cover?: string;
    /** corners for drawing */
    outline: V3[];
    /** the glass, where it does not fill the opening: the panes in and beside the leaf of a front door */
    panes?: V3[][];
};

/** An opening without a door in an outer wall: the sun comes in, but there is no blind that could keep it out. */
export type ScenePassage = {
    /** "<floor id>/<opening id>" */
    key: string;
    floor: string;
    outline: V3[];
};

export type SceneBox = {
    id: string;
    type: string;
    name: string;
    floor: string;
    footprint: Vec2[];
    y0: number;
    y1: number;
};

/** A mirror: the front of a piece of furniture that is one, as an upright rectangle. */
export type SceneMirror = {
    /** "<floor id>/<furniture id>" */
    key: string;
    name: string;
    floor: string;
    /** middle of the mirror */
    o: V3;
    /** unit vectors along its width and upwards, and the direction it looks to */
    eu: V3;
    ev: V3;
    n: V3;
    w: number;
    h: number;
};

export type SceneFloor = { id: string; name: string; elevation: number; height: number; rooms: Room[] };

export type Scene = {
    prisms: Prism[];
    panels: Panel[];
    windows: SceneWindow[];
    passages: ScenePassage[];
    /** furniture as boxes, only for drawing */
    furniture: SceneBox[];
    /** every piece of furniture that is a mirror by its kind or its name; which of them reflect is set by the user */
    mirrors: SceneMirror[];
    floors: SceneFloor[];
    /** direction of north in the plan, degrees clockwise from "up" */
    north: number;
    /** what could not be taken over, for the log */
    warnings: string[];
};

export type SceneOptions = {
    /** thickness of the roof at right angles to its face (m): the depth of the reveal of a roof window */
    roofThickness: number;
    /** rooms have a flat ceiling at their height also under a roof */
    atticCeiling: boolean;
    /** the railing of a balcony lets no sun through */
    solidRailing: boolean;
};

export const DEFAULT_SCENE_OPTIONS: SceneOptions = { roofThickness: 0.25, atticCeiling: true, solidRailing: false };

/** Furniture that is a mirror, by its kind in home3d or by the name the user gave it. */
const MIRROR = /mirror|spiegel/i;

/** Thickness of a floor that has nothing under it to reach down to (m). */
const SLAB = 0.2;
/** A floor reaches down to the floor below it if that ends no further below than this (m). */
const SLAB_MAX = 1;
const FLAT_SLAB = 0.25;
const CEILING = 0.05;
/** Distance of the columns of a wall's top (m). */
const TOP_STEP = 0.05;

const sub = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const dot = (p: V3, q: V3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const unit = (p: V3): V3 => {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return [p[0] / l, p[1] / l, p[2] / l];
};

function boxOf(points: readonly Vec2[]): [number, number, number, number] {
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const [x, z] of points) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
    }
    return [x0, z0, x1, z1];
}

function prism(kind: PrismKind, id: string, footprint: Vec2[], y0: number, y1: number, floor?: string): Prism {
    return { kind, id, floor, footprint, y0, y1, box: boxOf(footprint) };
}

/**
 * A flat polygon in space as a panel. Null if its corners are in a line.
 *
 * @param kind what it is
 * @param id name for messages
 * @param pts3 its corners
 * @param thickness how thick it is against its normal, which points upwards
 */
export function panel(kind: Panel['kind'], id: string, pts3: V3[], thickness: number): Panel | null {
    const o = pts3[0];
    let n: V3 | null = null;
    let eu: V3 = [1, 0, 0];
    for (let i = 1; i + 1 < pts3.length && !n; i++) {
        const c = cross(sub(pts3[i], o), sub(pts3[i + 1], o));
        if (Math.hypot(c[0], c[1], c[2]) > 1e-9) {
            n = unit(c);
            eu = unit(sub(pts3[i], o));
        }
    }
    if (!n) {
        return null;
    }
    if (n[1] < 0) {
        n = [-n[0], -n[1], -n[2]];
    }
    const ev = cross(n, eu);
    const box: Panel['box'] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of pts3) {
        for (const k of [0, -thickness]) {
            for (let i = 0; i < 3; i++) {
                const v = p[i] + n[i] * k;
                box[i] = Math.min(box[i], v);
                box[i + 3] = Math.max(box[i + 3], v);
            }
        }
    }
    return {
        kind,
        id,
        o,
        eu,
        ev,
        n,
        pts: pts3.map(p => [dot(sub(p, o), eu), dot(sub(p, o), ev)] as Vec2),
        thickness,
        holes: [],
        box,
    };
}

/**
 * A point of a room that lies in it: its centroid, or the middle between two corners that does.
 *
 * @param points corners of the room
 */
function inner(points: readonly Vec2[]): Vec2 {
    const c: Vec2 = [
        points.reduce((s, p) => s + p[0], 0) / points.length,
        points.reduce((s, p) => s + p[1], 0) / points.length,
    ];
    if (pointInPolygon(c, points)) {
        return c;
    }
    for (let i = 0; i < points.length; i++) {
        for (let j = i + 2; j < points.length; j++) {
            const m: Vec2 = [(points[i][0] + points[j][0]) / 2, (points[i][1] + points[j][1]) / 2];
            if (pointInPolygon(m, points)) {
                return m;
            }
        }
    }
    return c;
}

/**
 * The roof as home3d builds it, as sections: a roof made of sections as it is, a single flat or gable roof as the one
 * section it amounts to.
 *
 * @param b the building
 */
export function withSections(b: Building): Building {
    const roof = b.settings.roof;
    if (roof.type === 'custom') {
        return b;
    }
    const none: Building = { ...b, settings: { ...b.settings, roof: { ...roof, type: 'custom', sections: [] } } };
    const floor = b.floors
        .filter(f => f.rooms.some(r => r.points.length >= 3))
        .sort((p, q) => q.elevation - p.elevation)[0];
    if (!floor || (roof.type !== 'flat' && roof.type !== 'gable')) {
        return none;
    }
    const [fx0, fz0, fx1, fz1] = boxOf(floor.rooms.flatMap(r => r.points));
    const e = b.settings.wall_exterior;
    const [x0, z0, x1, z1] = [fx0 - e, fz0 - e, fx1 + e, fz1 + e];
    const top = floor.elevation + floor.height;
    const longX = x1 - x0 >= z1 - z0;
    const alongX = roof.ridge === 'short' ? !longX : longX;
    const section: RoofSection = {
        id: 'main',
        x0,
        z0,
        x1,
        z1,
        shape: roof.type,
        axis: alongX ? 'x' : 'z',
        eave_a: top,
        eave_b: top,
        pitch_a: roof.pitch,
        pitch_b: roof.pitch,
        base: top,
        overhang: roof.overhang,
    };
    return { ...none, settings: { ...none.settings, roof: { ...none.settings.roof, sections: [section] } } };
}

/**
 * The part of a profile across a section (v, height) above a level, as a closed polygon.
 *
 * @param profile points across the section with their heights
 * @param level height above the ground floor
 */
function above(profile: [number, number][], level: number): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i < profile.length; i++) {
        const [v, y] = profile[i];
        if (y >= level) {
            out.push([v, y]);
        }
        const next = profile[i + 1];
        if (next && (y - level) * (next[1] - level) < 0) {
            const t = (level - y) / (next[1] - y);
            out.push([v + (next[0] - v) * t, level]);
        }
    }
    if (out.length < 2) {
        return [];
    }
    const first = out[0];
    const last = out[out.length - 1];
    if (last[1] > level) {
        out.push([last[0], level]);
    }
    if (first[1] > level) {
        out.unshift([first[0], level]);
    }
    return out;
}

/**
 * The two slopes of a section as home3d numbers them for roof windows: corner at the eave, along the eave, up the slope.
 *
 * @param s the section
 * @param ov its overhang per edge
 */
function slopeFrames(s: RoofSection, ov: SectionOverhang): Map<string, { o: V3; eu: V3; es: V3 }> {
    const out = new Map<string, { o: V3; eu: V3; es: V3 }>();
    if (s.shape === 'flat' || s.shape === 'parapet' || s.open) {
        return out;
    }
    const fr = sectionFrame(s);
    const pr = sectionProfile(s);
    const oa = Math.max(0, ov.a);
    const ob = Math.max(0, ov.b);
    const U0 = fr.u0 - Math.max(0, ov.u0);
    const U1 = fr.u1 + Math.max(0, ov.u1);
    const P = (u: number, v: number, y: number): V3 => {
        const [x, z] = fr.at(u, v);
        return [x, y, z];
    };
    const add = (key: string, o: V3, eave: V3, ridge: V3): void => {
        out.set(key, { o, eu: unit(sub(eave, o)), es: unit(sub(ridge, o)) });
    };
    if (s.shape === 'pent') {
        add(`${s.id}:a`, P(U0, -oa, pr.y(-oa)), P(U1, -oa, pr.y(-oa)), P(U0, fr.w + ob, pr.y(fr.w + ob)));
        return out;
    }
    if (pr.vr > 0.3) {
        add(`${s.id}:a`, P(U0, -oa, pr.y(-oa)), P(U1, -oa, pr.y(-oa)), P(U0, pr.vr, pr.rh));
    }
    if (fr.w - pr.vr > 0.3) {
        add(`${s.id}:b`, P(U1, fr.w + ob, pr.y(fr.w + ob)), P(U0, fr.w + ob, pr.y(fr.w + ob)), P(U1, pr.vr, pr.rh));
    }
    return out;
}

function buildRoof(b: Building, opt: SceneOptions, scene: Scene): void {
    const roof = b.settings.roof;
    const sections = roof.sections ?? [];
    const floors = b.floors.filter(f => f.rooms.length > 0).sort((p, q) => p.elevation - q.elevation);
    if (!floors.length) {
        return;
    }
    const usable = sections.filter(s => Math.abs(s.x1 - s.x0) >= 0.1 && Math.abs(s.z1 - s.z0) >= 0.1);
    // as home3d: a dormer only as deep as its ridge meets the slope, a wing on to the ridge of the roof it runs into
    const plans = new Map(
        usable.map(sec => {
            const parent = dormerParent(sections, sec);
            const junction = parent ? null : wingJunction(sections, sec);
            const drawn: RoofSection = parent
                ? turnedDormer(sections, sec)
                    ? sec
                    : effectiveDormer(parent, sec)
                : junction
                  ? wingSection(sec, junction)
                  : sec;
            const own = sectionOverhang(b, parent ? drawn : sec, drawn.overhang ?? roof.overhang);
            const ov: SectionOverhang = junction ? { ...own, [junction.end === 0 ? 'u0' : 'u1']: 0 } : own;
            const sloped = !drawn.open && drawn.shape !== 'flat' && drawn.shape !== 'parapet';
            const covers = sloped ? sectionCovers(drawn, sectionGeometry(drawn, ov).faces) : [];
            return [sec, { parent, junction, drawn, ov, covers }] as const;
        }),
    );
    // where the roof windows are: on the slopes of the sections as they are stored
    const frames = new Map<string, { o: V3; eu: V3; es: V3 }>();
    for (const sec of usable) {
        for (const [key, f] of slopeFrames(sec, sectionOverhang(b, sec, sec.overhang ?? roof.overhang))) {
            frames.set(key, f);
        }
    }
    const quads = new Map<string, { key: string; pts: V3[] }[]>();
    for (const w of roof.windows ?? []) {
        const f = frames.get(w.face);
        if (!f) {
            scene.warnings.push(`roof window ${w.id}: its roof face ${w.face} is not a slope this adapter knows`);
            continue;
        }
        const at = (u: number, s: number): V3 => [
            f.o[0] + f.eu[0] * u + f.es[0] * s,
            f.o[1] + f.eu[1] * u + f.es[1] * s,
            f.o[2] + f.eu[2] * u + f.es[2] * s,
        ];
        const ww = w.w || 0.78;
        const wh = w.h || 1.18;
        const pts = [at(w.u, w.v), at(w.u + ww, w.v), at(w.u + ww, w.v + wh), at(w.u, w.v + wh)];
        const key = `roof/${w.id}`;
        const section = w.face.slice(0, w.face.lastIndexOf(':'));
        quads.set(section, [...(quads.get(section) ?? []), { key, pts }]);
        const cover = w.cover && w.cover !== 'none' ? w.cover : undefined;
        scene.windows.push({ key, id: w.id, name: w.name || w.id, roof: true, exterior: true, cover, outline: pts });
    }
    for (const sec of usable) {
        if (sec.open) {
            // a canopy is see-through
            continue;
        }
        const plan = plans.get(sec)!;
        const drawn = plan.drawn;
        const floor = sectionFloor(b, sec) ?? floors[0];
        const attic = floor.elevation + floor.height > sec.base + 0.05 && !sec.dormer && !plan.parent;
        const fr = sectionFrame(drawn);
        const pr = sectionProfile(drawn);
        const w = fr.w;
        const P = (u: number, v: number, y: number): V3 => {
            const [x, z] = fr.at(u, v);
            return [x, y, z];
        };
        const push = (kind: Panel['kind'], pts3: V3[], thickness: number): Panel | null => {
            const p = panel(kind, sec.id, pts3, thickness);
            if (p) {
                scene.panels.push(p);
            }
            return p;
        };
        if (drawn.shape === 'flat' || drawn.shape === 'parapet') {
            const parapet = drawn.shape === 'parapet';
            const ov = plan.ov;
            const poly: Vec2[] =
                drawn.points && drawn.points.length >= 3
                    ? sectionPolygon(drawn, parapet ? 0 : Math.max(0, Math.min(ov.a, ov.b, ov.u0, ov.u1)))
                    : parapet
                      ? [fr.at(fr.u0, 0), fr.at(fr.u1, 0), fr.at(fr.u1, w), fr.at(fr.u0, w)]
                      : [
                            fr.at(fr.u0 - ov.u0, -ov.a),
                            fr.at(fr.u1 + ov.u1, -ov.a),
                            fr.at(fr.u1 + ov.u1, w + ov.b),
                            fr.at(fr.u0 - ov.u0, w + ov.b),
                        ];
            const y = drawn.eave_a;
            scene.prisms.push(prism('roof', sec.id, poly, y, y + FLAT_SLAB));
            if (parapet) {
                const outer = signedArea(poly) >= 0 ? poly : [...poly].reverse();
                const innerRing: Vec2[] = offsetPolygon(outer, -0.2);
                for (let i = 0; i < outer.length && innerRing.length === outer.length; i++) {
                    const j = (i + 1) % outer.length;
                    scene.prisms.push(
                        prism(
                            'roof',
                            sec.id,
                            [outer[i], outer[j], innerRing[j], innerRing[i]],
                            y + FLAT_SLAB,
                            y + 0.65,
                        ),
                    );
                }
            }
            if (drawn.eave_a > drawn.base + 0.02 && !attic) {
                for (const [ua, va, ub, vb] of [
                    [fr.u0, 0, fr.u1, 0],
                    [fr.u1, 0, fr.u1, w],
                    [fr.u1, w, fr.u0, w],
                    [fr.u0, w, fr.u0, 0],
                ]) {
                    push('gable', [P(ua, va, drawn.base), P(ub, vb, drawn.base), P(ub, vb, y), P(ua, va, y)], 0);
                }
            }
            continue;
        }
        const geom = sectionGeometry(drawn, plan.ov);
        let faces: Q[][] = geom.faces;
        // the slope opens under every dormer sitting on this section
        const holes = sections
            .filter(d => d !== sec && dormerParent(sections, d) === sec && !crossAsWing(sections, d))
            .flatMap(d => dormerHoles(sec, d));
        for (const h of holes) {
            faces = faces.flatMap(f => cutHole(f, h));
        }
        // where sections overlap, each keeps only what shows above the others
        const others = usable.filter(q => sectionsCut(sections, sec, q));
        if (others.length) {
            const covers = coversIn(
                drawn,
                others.flatMap(q => plans.get(q)!.covers),
            );
            faces = faces.flatMap(f => cutUnder(f, covers));
        }
        for (const f of faces) {
            const p = push(
                'roof',
                f.map(([u, v, y]) => P(u, v, y)),
                opt.roofThickness,
            );
            if (!p) {
                continue;
            }
            for (const q of quads.get(sec.id) ?? []) {
                // a window lies in the piece of roof whose plane it is in
                if (q.pts.every(c => Math.abs(dot(sub(c, p.o), p.n)) < 0.02)) {
                    p.holes.push({ key: q.key, pts: q.pts.map(c => [dot(sub(c, p.o), p.eu), dot(sub(c, p.o), p.ev)]) });
                }
            }
        }
        // a dormer has its gable only at its front, the lower end of the slope it sits on
        let frontEnd: 0 | 1 | null = plan.junction ? ((1 - plan.junction.end) as 0 | 1) : null;
        if (plan.parent) {
            const parent = plan.parent;
            const pg = sectionGeometry(parent, { u0: 0, u1: 0, a: 0, b: 0 });
            const h = (u: number): number => {
                const [x, z] = fr.at(u, fr.w / 2);
                const [pu, pv] = sectionUV(parent, x, z);
                return sectionHeightAt(pg, pu, pv) ?? sectionProfile(parent).y(pv);
            };
            frontEnd = h(fr.u0) <= h(fr.u1) ? 0 : 1;
        }
        // walls up under the roof: the gable ends and the knee walls. Over an attic the walls of the floor reach the
        // roof themselves, but only up to the floor's height: the gable above that is closed here.
        const from = attic ? floor.elevation + floor.height : drawn.base;
        for (const end of [0, 1] as const) {
            const profile = geom.gables[end];
            if (!profile || (frontEnd !== null && frontEnd !== end)) {
                continue;
            }
            const poly = above(profile, from);
            const u = end === 0 ? fr.u0 : fr.u1;
            if (poly.length >= 3) {
                push(
                    'gable',
                    poly.map(([v, y]) => P(u, v, y)),
                    0,
                );
            }
        }
        if (!attic) {
            const [wu0, wu1] = plan.junction ? [sectionFrame(sec).u0, sectionFrame(sec).u1] : [fr.u0, fr.u1];
            for (const v of [0, w]) {
                const y = pr.y(v);
                if (y > drawn.base + 0.02) {
                    push('gable', [P(wu0, v, drawn.base), P(wu1, v, drawn.base), P(wu1, v, y), P(wu0, v, y)], 0);
                }
            }
        }
    }
}

function buildFloor(b: Building, floor: Floor, opt: SceneOptions, scene: Scene): void {
    const rooms = floor.rooms.filter(r => r.points.length >= 3);
    const free: FreeWall[] = floor.walls ?? [];
    const { walls } = generateWalls(
        rooms,
        { exterior: b.settings.wall_exterior, interior: b.settings.wall_interior },
        free,
    ) as {
        walls: Wall[];
    };
    const sections = b.settings.roof.sections ?? [];
    const ceiling = floor.elevation + floor.height;
    const sloped = sections.some(s => sectionCutsBelow(s, ceiling) && sectionAbove(s, floor.elevation));
    const roofAt = (x: number, z: number): number | null => roofUnderAt(b, x, z, floor.elevation);
    // its floor fills the space down to the rooms below, however thick the plan makes it
    const below = b.floors
        .filter(f => f.elevation < floor.elevation && f.rooms.some(r => r.points.length >= 3))
        .map(f => floor.elevation - (f.elevation + f.height))
        .filter(gap => gap > 0.02 && gap <= SLAB_MAX);
    const slab = below.length ? Math.min(...below) : SLAB;
    const shapes = new Map<Wall, WallShape>();
    walls.forEach((wall, index) => {
        if (wall.footprint.length < 3) {
            return;
        }
        const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
        if (len < 1e-3) {
            return;
        }
        const ax: Vec2 = [(wall.b[0] - wall.a[0]) / len, (wall.b[1] - wall.a[1]) / len];
        const nl: Vec2 = [-ax[1], ax[0]];
        // its own height: a low wall or a counter, never above the floor's; a sloping wall may rise above it
        const H = wall.slope
            ? Math.max(wall.slope.h0, wall.slope.h1)
            : Math.min(floor.height, wall.height ?? floor.height);
        if (H <= 0.01) {
            return;
        }
        // the mitred ends reach beyond a and b
        let sMin = 0;
        let sMax = len;
        for (const p of wall.footprint) {
            const s = (p[0] - wall.a[0]) * ax[0] + (p[1] - wall.a[1]) * ax[1];
            sMin = Math.min(sMin, s);
            sMax = Math.max(sMax, s);
        }
        const cols = Math.max(2, Math.ceil((sMax - sMin) / TOP_STEP) + 1);
        const step = (sMax - sMin) / (cols - 1);
        const rows = [wall.left, (wall.left - wall.right) / 2, -wall.right];
        let y1 = -Infinity;
        const top = rows.map(d =>
            Array.from({ length: cols }, (_, i) => {
                const s = sMin + i * step;
                const x = wall.a[0] + ax[0] * s + nl[0] * d;
                const z = wall.a[1] + ax[1] * s + nl[1] * d;
                const own = wall.slope ? Math.min(H, slopeTop(wall.slope, x, z)) : H;
                const r = sloped ? roofAt(x, z) : null;
                const y = floor.elevation + (r === null ? own : Math.min(own, r - floor.elevation));
                y1 = Math.max(y1, y);
                return y;
            }),
        );
        if (y1 <= floor.elevation + 0.01) {
            return;
        }
        const shape: WallShape = { a: wall.a, ax, s0: sMin, step, rows, top, holes: [], exterior: wall.exterior };
        shapes.set(wall, shape);
        scene.prisms.push({
            // an outer wall stands on the wall of the floor below: no gap in the front of the house
            ...prism(
                'wall',
                wall.free ?? `${floor.id}/${index}`,
                wall.footprint,
                wall.exterior && !wall.free ? floor.elevation - slab : floor.elevation,
                y1,
                floor.id,
            ),
            wall: shape,
        });
    });
    for (const o of floor.openings) {
        const host = openingHost(o, rooms, free);
        const hit = host ? locateOpening(walls, o, host) : null;
        const shape = hit ? shapes.get(hit.wall) : undefined;
        if (!hit || !shape || !(o.width > 0) || !(o.height > 0)) {
            if (o.type === 'window') {
                scene.warnings.push(`window ${o.id} on floor ${floor.id} sits in no wall`);
            }
            continue;
        }
        const wall = hit.wall;
        const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
        const width = Math.min(o.width, len);
        const s0 = Math.max(0, Math.min(len - width, hit.s - width / 2));
        const style = o.type === 'door' ? doorStyle(o, wall.exterior) : undefined;
        // as home3d: a sliding door in an outer wall is one of glass, between two rooms it is not
        const glazed = style === 'glass' || (style === 'sliding' && wall.exterior);
        const kind: HoleKind =
            o.type === 'window' || (glazed && wall.exterior)
                ? 'window'
                : o.type === 'garage'
                  ? 'garage'
                  : style === 'passage' || glazed
                    ? 'passage'
                    : 'door';
        const key = `${floor.id}/${o.id}`;
        const y0 = floor.elevation + Math.max(0, o.sill);
        const y1 = floor.elevation + Math.max(0, o.sill) + o.height;
        const hole: WallHole = { key, kind, s0, s1: s0 + width, y0, y1 };
        if (kind === 'door' && style) {
            hole.leaf = doorLeaf(o, style, { wall, room: host!.room, s0, width, floor: floor.elevation, y1 });
        }
        shape.holes.push(hole);
        // the glass of a front door lets the sun in like a window, and may have a blind like one
        const glass = wall.exterior ? (hole.leaf?.glass ?? []) : [];
        const open = kind === 'passage' && wall.exterior;
        if (kind !== 'window' && !glass.length && !open) {
            continue;
        }
        const room = rooms.find(r => r.id === o.room_id);
        const at = (s: number, y: number, d: number): V3 => [
            wall.a[0] + shape.ax[0] * s - shape.ax[1] * d,
            y,
            wall.a[1] + shape.ax[1] * s + shape.ax[0] * d,
        ];
        // an opening under a slope ends there
        const topAt = (s: number, y: number): number =>
            Math.min(
                y,
                shape.top[1][Math.max(0, Math.min(shape.top[1].length - 1, Math.round((s - shape.s0) / shape.step)))],
            );
        const pane = (from: number, to: number, low: number, high: number, d: number): V3[] => {
            const n = Math.max(1, Math.ceil((to - from) / 0.1));
            const upper: V3[] = [];
            for (let i = n; i >= 0; i--) {
                const s = from + ((to - from) * i) / n;
                upper.push(at(s, Math.max(low, topAt(s, high)), d));
            }
            return [at(from, low, d), at(to, low, d), ...upper];
        };
        // drawn in the middle of the wall
        const outline = pane(s0, s0 + width, y0, y1, (wall.left - wall.right) / 2);
        if (open) {
            scene.passages.push({ key, floor: floor.id, outline });
            continue;
        }
        const leaf = hole.leaf;
        scene.windows.push({
            key,
            id: o.id,
            name: o.name || o.id,
            floor: floor.id,
            room: o.room_id,
            roomName: room?.name,
            roof: false,
            exterior: wall.exterior,
            cover: o.cover && o.cover !== 'none' ? o.cover : undefined,
            outline,
            ...(leaf && { panes: glass.map(g => pane(g.s0, g.s1, g.y0, g.y1, (leaf.d0 + leaf.d1) / 2)) }),
        });
    }
    for (const room of rooms) {
        scene.prisms.push(
            prism('floor', `${floor.id}/${room.id}`, room.points, floor.elevation - slab, floor.elevation, floor.id),
        );
        const y = floor.elevation + Math.min(floor.height, room.ceiling_height ?? floor.height);
        const [cx, cz] = inner(room.points);
        const roofed = roofAt(cx, cz) !== null;
        if (roofed && !opt.atticCeiling) {
            continue;
        }
        scene.prisms.push({
            ...prism('ceiling', `${floor.id}/${room.id}`, room.points, y, y + CEILING, floor.id),
            // under a slope the ceiling ends where the roof comes down to it
            under: roofed ? roofAt : undefined,
        });
    }
    for (const a of floor.outdoor ?? []) {
        if (a.points.length < 3) {
            continue;
        }
        const base = floor.elevation + (a.offset ?? 0);
        if (a.type === 'balcony') {
            scene.prisms.push(prism('balcony', a.id, a.points, base - 0.18, base + 0.02, floor.id));
            if (opt.solidRailing) {
                const rail = a.height && a.height > 0.3 ? a.height : 1;
                for (let i = 0; i < a.points.length; i++) {
                    const p = a.points[i];
                    const q = a.points[(i + 1) % a.points.length];
                    if (alongRoom(rooms, p, q)) {
                        continue;
                    }
                    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
                    const n: Vec2 = [(-(q[1] - p[1]) / l) * 0.02, ((q[0] - p[0]) / l) * 0.02];
                    scene.prisms.push(
                        prism(
                            'railing',
                            a.id,
                            [
                                [p[0] - n[0], p[1] - n[1]],
                                [q[0] - n[0], q[1] - n[1]],
                                [q[0] + n[0], q[1] + n[1]],
                                [p[0] + n[0], p[1] + n[1]],
                            ],
                            base,
                            base + rail,
                            floor.id,
                        ),
                    );
                }
            }
        } else if (a.type === 'hedge') {
            scene.prisms.push(prism('hedge', a.id, a.points, base, base + (a.height ?? 1.2), floor.id));
        }
    }
    for (const f of floor.furniture ?? []) {
        // a mirror may be as thin as a sheet of glass
        const mirror = MIRROR.test(f.type) || MIRROR.test(f.name ?? '');
        if (!(f.w > 0.05 && f.h > 0.05 && (f.d > 0.05 || (mirror && f.d >= 0)))) {
            continue;
        }
        const r = (f.rotation * Math.PI) / 180;
        const c = Math.cos(r);
        const s = Math.sin(r);
        const corners: Vec2[] = [
            [-f.w / 2, -f.d / 2],
            [f.w / 2, -f.d / 2],
            [f.w / 2, f.d / 2],
            [-f.w / 2, f.d / 2],
        ];
        const y0 = floor.elevation + (f.mount_y ?? 0);
        scene.furniture.push({
            id: f.id,
            type: f.type,
            name: f.name || f.type,
            floor: floor.id,
            footprint: corners.map(([x, z]) => [f.x + x * c - z * s, f.z + x * s + z * c]),
            y0,
            y1: y0 + f.h,
        });
        if (mirror) {
            // its front looks along (-sin, cos) of its turn, as home3d places things at a wall
            const n: V3 = [-s, 0, c];
            scene.mirrors.push({
                key: `${floor.id}/${f.id}`,
                name: f.name || f.type,
                floor: floor.id,
                o: [f.x + (n[0] * f.d) / 2, y0 + f.h / 2, f.z + (n[2] * f.d) / 2],
                eu: [c, 0, s],
                ev: [0, 1, 0],
                n,
                w: f.w,
                h: f.h,
            });
        }
    }
}

/**
 * Whether an edge runs along the outline of a room: a balcony has no railing at the wall of the house.
 *
 * @param rooms rooms of the floor
 * @param p start of the edge
 * @param q end of the edge
 */
function alongRoom(rooms: readonly Room[], p: Vec2, q: Vec2): boolean {
    const mid: Vec2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const dx = q[0] - p[0];
    const dz = q[1] - p[1];
    const len = Math.hypot(dx, dz) || 1;
    return rooms.some(r =>
        r.points.some((a, i) => {
            const b = r.points[(i + 1) % r.points.length];
            const ex = b[0] - a[0];
            const ez = b[1] - a[1];
            const el = Math.hypot(ex, ez) || 1;
            if (Math.abs((dx * ez - dz * ex) / (len * el)) > 0.05) {
                return false;
            }
            const t = Math.max(0, Math.min(1, ((mid[0] - a[0]) * ex + (mid[1] - a[1]) * ez) / (el * el)));
            return Math.hypot(a[0] + ex * t - mid[0], a[1] + ez * t - mid[1]) < 0.4;
        }),
    );
}

/**
 * The house of a plan as bodies.
 *
 * @param building the building of a plan of home3d, already checked
 * @param options how to build what the plan does not say
 */
export function buildScene(building: Building, options: Partial<SceneOptions> = {}): Scene {
    const opt = { ...DEFAULT_SCENE_OPTIONS, ...options };
    const b = withSections(building);
    const scene: Scene = {
        prisms: [],
        panels: [],
        windows: [],
        passages: [],
        furniture: [],
        mirrors: [],
        floors: b.floors
            .filter(f => f.rooms.some(r => r.points.length >= 3))
            .sort((p, q) => p.elevation - q.elevation)
            .map(f => ({
                id: f.id,
                name: f.name,
                elevation: f.elevation,
                height: f.height,
                rooms: f.rooms.filter(r => r.points.length >= 3),
            })),
        north: b.settings.north,
        warnings: [],
    };
    for (const floor of b.floors) {
        buildFloor(b, floor, opt, scene);
    }
    buildRoof(b, opt, scene);
    return scene;
}
