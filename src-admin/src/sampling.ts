/** Pure helpers for showing the sun on a zone: how fine it is sampled and what is drawn of it. No React. */

import type { Zone, ZoneLight } from '../../src/lib/zones';

/** Surface of the six faces of a zone (m²). */
export function zoneSurface(zone: Pick<Zone, 'w' | 'd' | 'bottom' | 'top'>): number {
    const h = Math.abs(zone.top - zone.bottom);
    return 2 * (zone.w * zone.d + zone.w * h + zone.d * h);
}

/**
 * Distance of the points on a zone (m): the one that is set, or a wider one if that would give too many points.
 *
 * @param zone the box
 * @param grid distance that is set (m)
 * @param maxPoints most points the page follows for one zone
 */
export function limitedGrid(zone: Pick<Zone, 'w' | 'd' | 'bottom' | 'top'>, grid: number, maxPoints: number): number {
    const g = Math.max(0.01, grid);
    const surface = zoneSurface(zone);
    return surface / (g * g) <= maxPoints ? g : Math.sqrt(surface / Math.max(1, maxPoints));
}

/** Share of the sunward points that lie in the sun (0 … 100). */
export function litShare(light: Pick<ZoneLight, 'facing' | 'lit'>): number {
    return light.facing ? (100 * light.lit) / light.facing : 0;
}

/**
 * A few of many, evenly spread over the list.
 *
 * @param items all of them
 * @param max how many at most
 */
export function thin<T>(items: readonly T[], max: number): T[] {
    if (items.length <= max) {
        return [...items];
    }
    if (max <= 0) {
        return [];
    }
    return Array.from({ length: max }, (_, i) => items[Math.floor(((i + 0.5) * items.length) / max)]);
}
