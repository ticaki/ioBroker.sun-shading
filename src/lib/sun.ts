/**
 * Position of the sun (NOAA solar calculator, after Meeus: Astronomical Algorithms). Good to about 0.01° between
 * 1900 and 2100, far finer than the half degree the sun's disc is wide.
 */

const RAD = Math.PI / 180;

export type V3 = [number, number, number];

export type SunPosition = {
    /** degrees clockwise from north */
    azimuth: number;
    /** degrees above the horizon, of the centre of the disc, without refraction */
    elevation: number;
};

/**
 * Where the sun stands.
 *
 * @param t time in ms since 1970
 * @param lat latitude in degrees, north positive
 * @param lon longitude in degrees, east positive
 */
export function sunPosition(t: number, lat: number, lon: number): SunPosition {
    const T = (t / 86400000 + 2440587.5 - 2451545) / 36525;
    const L0 = (((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360) + 360) % 360;
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C =
        Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
        Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) +
        Math.sin(3 * M * RAD) * 0.000289;
    const omega = 125.04 - 1934.136 * T;
    const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * RAD);
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos(omega * RAD);
    const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD));
    const y = Math.tan((eps / 2) * RAD) ** 2;
    const eot =
        (4 *
            (y * Math.sin(2 * L0 * RAD) -
                2 * e * Math.sin(M * RAD) +
                4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) -
                0.5 * y * y * Math.sin(4 * L0 * RAD) -
                1.25 * e * e * Math.sin(2 * M * RAD))) /
        RAD;
    const utcMin = (((t % 86400000) + 86400000) % 86400000) / 60000;
    const tst = (((utcMin + eot + 4 * lon) % 1440) + 1440) % 1440;
    const ha = (tst / 4 - 180) * RAD;
    const phi = lat * RAD;
    const cosZ = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
    const elevation = 90 - Math.acos(Math.min(1, Math.max(-1, cosZ))) / RAD;
    const azimuth =
        (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) / RAD + 540) % 360;
    return { azimuth, elevation };
}

/**
 * Unit vector from the house towards the sun in the coordinates of the plan: x to the right, y upwards, z downwards
 * in the plan.
 *
 * @param sun position of the sun
 * @param north direction of north in the plan, degrees clockwise from "up" (as home3d stores it)
 */
export function sunVector(sun: SunPosition, north: number): V3 {
    const a = (north + sun.azimuth) * RAD;
    const c = Math.cos(sun.elevation * RAD);
    return [Math.sin(a) * c, Math.sin(sun.elevation * RAD), -Math.cos(a) * c];
}

/**
 * The sun is seen down to this elevation (degrees): the air bends its light by about 0.6° at the horizon, so its middle
 * is still seen there when it is that far below by calculation.
 */
export const HORIZON = -0.6;

/** The light of a sun that is only seen because the air bends it comes in level: a hair above the horizon (degrees). */
const LEVEL = 0.01;

/**
 * Whether the sun can be seen from a place without hills, trees or houses around it.
 *
 * @param sun position of the sun
 */
export function sunIsUp(sun: SunPosition): boolean {
    return sun.elevation > HORIZON;
}

/**
 * Whether the sun is high enough to shade.
 *
 * @param sun position of the sun
 * @param minElevation the limit of the user in degrees, taken as it is; only 0 means as long as the sun is seen
 */
export function sunIsHighEnough(sun: SunPosition, minElevation: number): boolean {
    return minElevation === 0 ? sunIsUp(sun) : sun.elevation >= minElevation;
}

/**
 * Unit vector from the house towards where the light of the sun comes from, see `sunVector()`.
 *
 * @param sun position of the sun
 * @param north direction of north in the plan
 */
export function lightVector(sun: SunPosition, north: number): V3 {
    return sunVector(sunIsUp(sun) ? { ...sun, elevation: Math.max(sun.elevation, LEVEL) } : sun, north);
}
