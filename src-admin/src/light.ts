/** The sun on the zones as the page shows it, calculated with the code of the adapter itself. */

import type { Scene, SceneMirror } from '../../src/lib/scene';
import type { V3 } from '../../src/lib/sun';
import {
    lightOf,
    pointsLight,
    zonePoints,
    zoneWindows,
    type PointLight,
    type Zone,
    type ZoneLight,
} from '../../src/lib/zones';
import { landing, trace } from '../../src/lib/trace';
import { lightPieces, mirrorSources, patchGrid, piecesByFloor, sunPieces, type PatchPiece } from './patch-view';
import { limitedGrid } from './sampling';

/** What the sun does on one zone. */
export type ZoneResult = {
    /** the points on faces that look towards the sun or a mirror */
    points: PointLight[];
    light: ZoneLight;
    /** keys of the windows whose blind comes down for this zone */
    windows: string[];
    /** the points are further apart than set, to keep the page fluid */
    coarse: boolean;
};

export type LightOptions = {
    /** distance of the points that is set (m) */
    grid: number;
    doorsOpen: boolean;
    /** the mirrors that are followed */
    mirrors: readonly SceneMirror[];
    /** most points per zone */
    maxPoints: number;
    /** keys of the windows the user switched off: no blind comes down for them */
    ignored?: readonly string[];
};

/**
 * Follows the sun to every zone that is switched on and stands on a floor of the plan.
 *
 * @param scene the house
 * @param zones the zones
 * @param toSun unit vector towards the sun
 * @param options how fine and what is open
 */
export function computeLight(
    scene: Scene,
    zones: readonly Zone[],
    toSun: V3,
    options: LightOptions,
): Record<string, ZoneResult> {
    const out: Record<string, ZoneResult> = {};
    for (const zone of zones) {
        const floor = scene.floors.find(f => f.id === zone.floor);
        if (!floor || !zone.enabled) {
            continue;
        }
        const grid = limitedGrid(zone, options.grid, options.maxPoints);
        const all = pointsLight(scene, zonePoints(zone, floor.elevation, grid), toSun, {
            doorsOpen: options.doorsOpen,
            mirrors: options.mirrors,
        });
        const light = lightOf(all);
        out[zone.id] = {
            points: all.filter(p => p.facing),
            light,
            windows: zoneWindows(zone, light).filter(key => !options.ignored?.includes(key)),
            coarse: grid > options.grid + 1e-9,
        };
    }
    return out;
}

/** Where the sun falls into the house. */
export type Patches = {
    /** the pieces of floor and wall it lies on, by floor */
    byFloor: Record<string, PatchPiece[]>;
    /** the pieces a mirror throws it onto, by floor */
    mirrored: Record<string, PatchPiece[]>;
    /** keys of the windows and passages it comes through */
    windows: string[];
    /** how many rays were followed for it, and how many of them for the mirrors */
    rays: number;
    mirrorRays: number;
};

export type PatchOptions = {
    doorsOpen: boolean;
    /** size of the cells the windows are cut into at first (m) */
    grid: number;
    /** most of these cells for all windows together */
    maxCells: number;
    /** how often the cells on the edge of the light are cut into four */
    depth: number;
    /** how often more where the light bends from one surface onto another */
    kinkDepth: number;
    /** rays after which nothing is cut further */
    maxRays: number;
    /** the mirrors that are followed; each throws the sun on once */
    mirrors?: readonly SceneMirror[];
    /** rays the mirrors have of their own, so that they take nothing from the windows */
    mirrorRays: number;
};

/**
 * Every pane and passage the sun can come in by, a front door with a pane on either side of its leaf with both.
 *
 * @param scene the house
 */
export function sunOpenings(scene: Pick<Scene, 'windows' | 'passages'>): { key: string; outline: V3[] }[] {
    return [
        ...scene.windows.flatMap(w => (w.panes ?? [w.outline]).map(outline => ({ key: w.key, outline }))),
        ...scene.passages,
    ];
}

/**
 * Follows the light of every window and passage into the house, and what the mirrors throw on, to show where it lies. The zones
 * do not matter here.
 *
 * @param scene the house
 * @param toSun unit vector towards the sun
 * @param options what is open and how fine the light is followed
 */
export function computePatches(scene: Scene, toSun: V3, options: PatchOptions): Patches {
    if (toSun[1] <= 0) {
        return { byFloor: {}, mirrored: {}, windows: [], rays: 0, mirrorRays: 0 };
    }
    const inwards: V3 = [-toSun[0], -toSun[1], -toSun[2]];
    const how = { doorsOpen: options.doorsOpen };
    const openings = sunOpenings(scene);
    const { pieces, rays } = sunPieces(
        openings,
        inwards,
        {
            // the sun must reach the opening from outside: past the overhang, the balcony, the reveal
            blocked: p => trace(scene, p, toSun, how).blocked,
            landing: p => landing(scene, p, inwards, how),
        },
        { ...options, grid: patchGrid(openings, options.grid, options.maxCells) },
    );
    const lit = new Set(pieces.map(p => p.window));
    // one bounce and no more: the light of a mirror is followed like that of a window, without any mirror
    const thrown = lightPieces(
        mirrorSources(
            options.mirrors ?? [],
            toSun,
            p => !trace(scene, p, toSun, how).blocked,
            (p, direction) => landing(scene, p, direction, how),
        ),
        { ...options, maxRays: options.mirrorRays },
    );
    return {
        byFloor: piecesByFloor(pieces, scene.floors),
        mirrored: piecesByFloor(thrown.pieces, scene.floors),
        windows: [...new Set(openings.filter((_o, i) => lit.has(i)).map(o => o.key))],
        rays: rays + thrown.rays,
        mirrorRays: thrown.rays,
    };
}
