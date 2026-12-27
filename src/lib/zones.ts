/**
 * The boxes the user puts into the house, and how much sun reaches each: its faces are covered with points, and from
 * every point that looks towards the sun a ray is followed.
 */

import type { Scene } from './scene';
import type { V3 } from './sun';
import { mirrored, trace, traceMirror, type TraceOptions } from './trace';

/** A box in the house: a place that shall not lie in the sun (a sofa, a desk, a screen, a patch of floor). */
export type Zone = {
    id: string;
    name: string;
    /** id of the floor of the plan it stands on */
    floor: string;
    /** middle in the plan (m) */
    x: number;
    z: number;
    /** size in the plan before turning: along x and along z (m) */
    w: number;
    d: number;
    /** degrees, clockwise as the plan shows it */
    rotation: number;
    /** lower and upper face above the floor (m) */
    bottom: number;
    top: number;
    /** keys of the windows that count for it; empty = every window */
    windows: string[];
    /** share of its sunward faces (0 … 100 %) that must lie in the sun through a window to shade that window */
    minShare: number;
    enabled: boolean;
};

export type ZonePoint = {
    p: V3;
    /** outward normal of the face it lies on */
    n: V3;
};

export type ZoneLight = {
    /** points on faces that look towards the sun */
    facing: number;
    /** of those, how many the sun reaches */
    lit: number;
    /** per window key: points the sun reaches through it */
    byWindow: Record<string, number>;
    /** points the sun reaches through no window (the box stands outside, or behind an open door) */
    open: number;
};

/**
 * The four corners of a zone in the plan.
 *
 * @param zone the zone
 */
export function zoneCorners(zone: Pick<Zone, 'x' | 'z' | 'w' | 'd' | 'rotation'>): [number, number][] {
    const r = (zone.rotation * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    return [
        [-zone.w / 2, -zone.d / 2],
        [zone.w / 2, -zone.d / 2],
        [zone.w / 2, zone.d / 2],
        [-zone.w / 2, zone.d / 2],
    ].map(([x, z]) => [zone.x + x * c - z * s, zone.z + x * s + z * c]);
}

/**
 * Points on the six faces of a zone, about `grid` metres apart.
 *
 * @param zone the box
 * @param elevation height of its floor above the ground floor (m)
 * @param grid distance of the points (m)
 */
export function zonePoints(zone: Zone, elevation: number, grid: number): ZonePoint[] {
    const r = (zone.rotation * Math.PI) / 180;
    const ex: V3 = [Math.cos(r), 0, Math.sin(r)];
    const ez: V3 = [-Math.sin(r), 0, Math.cos(r)];
    const ey: V3 = [0, 1, 0];
    const y0 = elevation + Math.min(zone.bottom, zone.top);
    const h = Math.abs(zone.top - zone.bottom);
    const centre: V3 = [zone.x, y0 + h / 2, zone.z];
    const out: ZonePoint[] = [];
    // each face: its normal with half the size along it, and the two axes that span it
    const faces: [V3, number, V3, number, V3, number][] = [
        [ex, zone.w, ez, zone.d, ey, h],
        [ez, zone.d, ex, zone.w, ey, h],
        [ey, h, ex, zone.w, ez, zone.d],
    ];
    const g = Math.max(0.01, grid);
    for (const [n, ln, a, la, b, lb] of faces) {
        if (!(la > 0) || !(lb > 0)) {
            continue;
        }
        const na = Math.max(1, Math.round(la / g));
        const nb = Math.max(1, Math.round(lb / g));
        for (const side of [1, -1]) {
            const normal: V3 = [n[0] * side, n[1] * side, n[2] * side];
            for (let i = 0; i < na; i++) {
                for (let j = 0; j < nb; j++) {
                    const u = ((i + 0.5) / na - 0.5) * la;
                    const v = ((j + 0.5) / nb - 0.5) * lb;
                    const k = (side * ln) / 2;
                    out.push({
                        p: [
                            centre[0] + n[0] * k + a[0] * u + b[0] * v,
                            centre[1] + n[1] * k + a[1] * u + b[1] * v,
                            centre[2] + n[2] * k + a[2] * u + b[2] * v,
                        ],
                        n: normal,
                    });
                }
            }
        }
    }
    return out;
}

/** What became of one point of a zone. */
export type PointLight = {
    p: V3;
    /** its face looks towards the sun, or towards a mirror that shows the sun */
    facing: boolean;
    /** the sun reaches it */
    lit: boolean;
    /** keys of the windows the sun comes through */
    through: string[];
    /** what stands in the way, if it is not lit */
    by?: { kind: string; id: string };
    /** the sun comes by way of this mirror: its key and where on it the ray turns */
    mirror?: string;
    at?: V3;
};

/**
 * Follows the sun to every point of a zone, for drawing and explaining.
 *
 * @param scene the house
 * @param points points of the zone, see zonePoints
 * @param toSun unit vector towards the sun
 * @param options what is open
 */
export function pointsLight(
    scene: Scene,
    points: readonly ZonePoint[],
    toSun: V3,
    options: TraceOptions,
): PointLight[] {
    const up = toSun[1] > 0;
    const mirrors = up ? (options.mirrors ?? []).map(m => ({ m, d: mirrored(m, toSun) })) : [];
    return points.map(({ p, n }): PointLight => {
        const facing = up && n[0] * toSun[0] + n[1] * toSun[1] + n[2] * toSun[2] > 1e-6;
        const direct = facing ? trace(scene, p, toSun, options) : undefined;
        if (direct && !direct.blocked) {
            return { p, facing, lit: true, through: direct.through };
        }
        for (const { m, d } of mirrors) {
            if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] <= 1e-6) {
                continue;
            }
            const hit = traceMirror(scene, p, toSun, m, options);
            if (hit) {
                return { p, facing: true, lit: true, through: hit.through, mirror: hit.mirror, at: hit.at };
            }
        }
        return { p, facing, lit: false, through: [], by: direct?.by };
    });
}

/**
 * Counts what became of the points of a zone.
 *
 * @param points what pointsLight found
 */
export function lightOf(points: readonly PointLight[]): ZoneLight {
    const out: ZoneLight = { facing: 0, lit: 0, byWindow: {}, open: 0 };
    for (const point of points) {
        if (!point.facing) {
            continue;
        }
        out.facing++;
        if (!point.lit) {
            continue;
        }
        out.lit++;
        if (!point.through.length) {
            out.open++;
        }
        for (const key of point.through) {
            out.byWindow[key] = (out.byWindow[key] ?? 0) + 1;
        }
    }
    return out;
}

/**
 * How much sun reaches the points of a zone.
 *
 * @param scene the house
 * @param points points of the zone, see zonePoints
 * @param toSun unit vector towards the sun
 * @param options what is open
 */
export function zoneLight(scene: Scene, points: readonly ZonePoint[], toSun: V3, options: TraceOptions): ZoneLight {
    return lightOf(pointsLight(scene, points, toSun, options));
}

/**
 * The windows whose blind must come down for a zone: those through which enough of it lies in the sun.
 *
 * @param zone the box
 * @param light what zoneLight found
 */
export function zoneWindows(zone: Pick<Zone, 'windows' | 'minShare'>, light: ZoneLight): string[] {
    if (!light.facing) {
        return [];
    }
    const need = Math.max(0, zone.minShare) / 100;
    return Object.keys(light.byWindow)
        .filter(key => !zone.windows.length || zone.windows.includes(key))
        .filter(key => {
            const share = light.byWindow[key] / light.facing;
            return share > 0 && share >= need;
        })
        .sort();
}
