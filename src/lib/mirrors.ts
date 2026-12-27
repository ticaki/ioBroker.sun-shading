/**
 * The mirrors that throw the sun on: those of the furniture of home3d the user ticked, and those he put in himself.
 */

import type { Scene, SceneMirror } from './scene';
import type { MirrorSetting, Settings } from './settings';

/**
 * A mirror of the user as a rectangle in the house.
 *
 * @param mirror what the user set
 * @param elevation height of its floor above the ground floor (m)
 */
export function ownMirror(mirror: MirrorSetting, elevation: number): SceneMirror {
    const r = (mirror.rotation * Math.PI) / 180;
    const t = (mirror.tilt * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    // upright it looks along (-sin, cos) of its turn, like the furniture of home3d; leaning back it looks upwards
    const ev: [number, number, number] = [s * Math.sin(t), Math.cos(t), -c * Math.sin(t)];
    const k = mirror.h / 2;
    return {
        key: `own/${mirror.id}`,
        name: mirror.name,
        floor: mirror.floor,
        o: [mirror.x + ev[0] * k, elevation + mirror.bottom + ev[1] * k, mirror.z + ev[2] * k],
        eu: [c, 0, s],
        ev,
        n: [-s * Math.cos(t), Math.sin(t), c * Math.cos(t)],
        w: mirror.w,
        h: mirror.h,
    };
}

/**
 * All mirrors the adapter follows the sun over.
 *
 * @param scene the house
 * @param settings the settings of the instance
 */
export function trackedMirrors(scene: Scene, settings: Pick<Settings, 'mirrors' | 'ownMirrors'>): SceneMirror[] {
    const out = scene.mirrors.filter(m => settings.mirrors.includes(m.key));
    for (const mirror of settings.ownMirrors) {
        const floor = scene.floors.find(f => f.id === mirror.floor);
        if (floor && mirror.enabled) {
            out.push(ownMirror(mirror, floor.elevation));
        }
    }
    return out;
}
