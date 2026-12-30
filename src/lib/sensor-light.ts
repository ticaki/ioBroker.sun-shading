/**
 * A light sensor outdoors: what its value says about the sun. A sensor that lies flat gets the sun of the evening
 * only grazing and reports little of it, while a wall that faces the sun gets all of it; and it can stand in the
 * shade of the house itself. Both follow from where it is and where the sun stands.
 */

import type { Scene } from './scene';
import { lightVector, sunPosition, sunVector, type V3 } from './sun';
import { trace, type TraceOptions } from './trace';

/** Where a light sensor is and how it is turned. */
export type SensorPlace = {
    /** id of the floor of the plan its height is counted from */
    floor: string;
    /** in the plan (m) */
    x: number;
    z: number;
    /** above the floor (m) */
    height: number;
    /** degrees it is tilted: 0 = lies flat and looks up, 90 = upright */
    tilt: number;
    /** where it looks when it is tilted: degrees clockwise from north */
    direction: number;
};

/**
 * What the sun does to a sensor. The value times `factor` is what a surface gets that faces the sun.
 * - sun: it sees the sun
 * - shade: it is in the shade of the house, or so close to it that the plan may be a little off
 * - grazing: the sun only grazes it, or stands behind it
 */
export type SensorSun = { sees: 'sun' | 'shade' | 'grazing'; factor: number } | { sees: 'night' };

/** The sun must stand at least this high above the surface of the sensor (degrees). */
const GRAZING = 10;
/** The shade counts this much earlier and longer than the plan says (ms): neither the plan nor the place is exact. */
const MARGIN = 15 * 60_000;

/**
 * Where a sensor is in the house, or undefined if its floor is not in the plan.
 *
 * @param scene the house
 * @param place where the sensor is
 */
export function sensorPoint(scene: Scene, place: SensorPlace): V3 | undefined {
    const floor = scene.floors.find(f => f.id === place.floor);
    return floor && [place.x, floor.elevation + place.height, place.z];
}

/**
 * What the sun does to a sensor.
 *
 * @param scene the house, with the obstacles in it
 * @param place where the sensor is
 * @param t time in ms since 1970
 * @param where where the house stands
 * @param where.latitude its latitude
 * @param where.longitude its longitude
 * @param options how rays are followed
 * @returns undefined if the floor of the sensor is not in the plan
 */
export function sensorSun(
    scene: Scene,
    place: SensorPlace,
    t: number,
    where: { latitude: number; longitude: number },
    options: TraceOptions,
): SensorSun | undefined {
    const point = sensorPoint(scene, place);
    if (!point) {
        return undefined;
    }
    const sunAt = (time: number): V3 => lightVector(sunPosition(time, where.latitude, where.longitude), scene.north);
    const toSun = sunAt(t);
    if (toSun[1] <= 0) {
        return { sees: 'night' };
    }
    const looks = sunVector({ azimuth: place.direction, elevation: 90 - place.tilt }, scene.north);
    const cos = toSun[0] * looks[0] + toSun[1] * looks[1] + toSun[2] * looks[2];
    const least = Math.sin((GRAZING * Math.PI) / 180);
    if (cos < least) {
        // not more than for a sensor that lies flat, and never without end
        return { sees: 'grazing', factor: 1 / Math.max(toSun[1], least) };
    }
    const shaded = [t, t - MARGIN, t + MARGIN].some(time => {
        const ray = sunAt(time);
        return ray[1] > 0 && trace(scene, point, ray, options).blocked;
    });
    return { sees: shaded ? 'shade' : 'sun', factor: 1 / cos };
}

/**
 * What a light sensor says about the sun now. So much light comes from the sun only, so a bright one always counts.
 * A dark one only counts while it would see the sun: in the shade, or behind a blind, it is dark in any weather.
 *
 * @param limits the sun shines from `on` on and does not below `off`
 * @param limits.on the upper limit
 * @param limits.off the lower limit
 * @param value its value
 * @param seen what the sun does to it; undefined = it has no place in the plan, its value counts as it is
 * @param covered it hangs behind a blind
 * @returns undefined if it says nothing
 */
export function sensorSays(
    limits: { on: number; off: number },
    value: number,
    seen: SensorSun | undefined,
    covered = false,
): boolean | undefined {
    if (seen?.sees === 'night') {
        return undefined;
    }
    const counts = value * (seen?.factor ?? 1);
    if (counts >= limits.on) {
        return true;
    }
    return counts < limits.off && !covered && (!seen || seen.sees === 'sun') ? false : undefined;
}

/** When a light sensor said last that the sun shines, and that it does not: any number that grows, 0 = never. */
export type SensorWord = { yes: number; no: number };

/**
 * Whether the sun shines, after all the light sensors that are asked: what was said last counts, and a sensor that
 * sees the sun counts more than one that does not see it at the same time.
 *
 * @param words what they said
 */
export function sunShines(words: readonly SensorWord[]): boolean {
    const yes = Math.max(0, ...words.map(w => w.yes));
    return yes > 0 && yes >= Math.max(0, ...words.map(w => w.no));
}

/**
 * A place to start from: two metres in front of the south side of the house, two metres up, flat.
 *
 * @param scene the house
 */
export function newSensorPlace(scene: Scene): SensorPlace {
    const points = scene.prisms.filter(p => p.kind === 'wall').flatMap(p => p.footprint);
    const [sx, , sz] = sunVector({ azimuth: 180, elevation: 0 }, scene.north);
    const reach = (x: number, z: number): number => x * sx + z * sz;
    const front = points.length ? Math.max(...points.map(p => reach(p[0], p[1]))) : 0;
    const side = points.map(p => p[0] * -sz + p[1] * sx);
    const middle = side.length ? (Math.min(...side) + Math.max(...side)) / 2 : 0;
    const cm = (v: number): number => Math.round(v * 100) / 100;
    return {
        floor: (scene.floors.find(f => f.elevation >= 0) ?? scene.floors[0])?.id ?? '',
        x: cm(sx * (front + 2) - sz * middle),
        z: cm(sz * (front + 2) + sx * middle),
        height: 2,
        tilt: 0,
        direction: 180,
    };
}
