/**
 * The obstacles the user puts into the house: boxes that let no sun through – a cupboard, a partition, a tree in a
 * tub. They join the bodies of the house, so a ray stops at them as it stops at a wall.
 */

import type { Prism, Scene } from './scene';
import { zoneCorners } from './zones';

/** A box that stands in the way of the sun. */
export type Obstacle = {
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
    enabled: boolean;
};

/**
 * The house with the obstacles in it. Those that are switched off or stand on a floor the plan does not have are
 * left out.
 *
 * @param scene the house
 * @param obstacles the obstacles of the settings
 */
export function withObstacles(scene: Scene, obstacles: readonly Obstacle[]): Scene {
    const prisms: Prism[] = [];
    for (const o of obstacles) {
        const floor = scene.floors.find(f => f.id === o.floor);
        if (!floor || !o.enabled) {
            continue;
        }
        const footprint = zoneCorners(o);
        const xs = footprint.map(p => p[0]);
        const zs = footprint.map(p => p[1]);
        prisms.push({
            kind: 'obstacle',
            id: o.id,
            floor: o.floor,
            footprint,
            y0: floor.elevation + o.bottom,
            y1: floor.elevation + o.top,
            box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
        });
    }
    return prisms.length ? { ...scene, prisms: [...scene.prisms, ...prisms] } : scene;
}
