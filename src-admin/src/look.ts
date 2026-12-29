/** Colours of the plan and the 3D view, the same in both. */

export const COLORS = {
    wall: '#8d8d8d',
    wallDark: '#b9b9b9',
    floor: '#d9cdb8',
    ceiling: '#e8e8e8',
    roof: '#a8553c',
    gable: '#c9bfae',
    balcony: '#9aa3ad',
    hedge: '#5f8f4e',
    furniture: '#a58b6f',
    window: '#4aa3df',
    /** leaf of a door that is shut */
    door: '#a1887f',
    /** arrow at a window the sun comes through, and at one that brings its blind down */
    arrow: '#ffc400',
    windowHot: '#ff6d00',
    mirror: '#7fd4ff',
    zone: '#2e9c8f',
    zoneHot: '#ff6d00',
    zoneOff: '#9e9e9e',
    /** sun on a zone: strong, to stand out from the patches around it */
    lit: '#ff9800',
    /** sun on floors and walls: pale */
    patch: '#ffe866',
    /** sun a mirror throws onto floors and walls: paler and cooler, like the rays of a mirror */
    patchMirror: '#c4f6fb',
    /** the same two with the light set off from the house: strong, on a house that is all grey */
    patchStrong: '#ffc400',
    patchMirrorStrong: '#26d9f0',
    /** the house, and what is behind it, with the light set off */
    dimHouse: '#7b8791',
    dimEdge: '#aab6c0',
    dimSky: '#1d2328',
    litMirror: '#00e5ff',
    shaded: '#37474f',
    ray: '#ffb300',
    rayMirror: '#00b8d4',
    sun: '#ffc400',
    select: '#1976d2',
    slab: '#b0bec5',
    obstacle: '#7e57c2',
    /** a light sensor in the shade; in the sun it has the colour of the sun */
    sensorShaded: '#78909c',
} as const;

/** Translate and fill in {placeholders}. */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

/** A number as the language of the page writes it, without digits that say nothing. */
export function formatNumber(v: number, lang: string, digits = 2): string {
    try {
        return v.toLocaleString(lang, { maximumFractionDigits: digits, useGrouping: false });
    } catch {
        return String(Math.round(v * 10 ** digits) / 10 ** digits);
    }
}

/** What the mouse does in the plan: choose and move, or put something new into it. */
export type Tool = 'select' | 'zone' | 'mirror' | 'obstacle' | 'wall' | 'window' | 'slab';

/** What is chosen in the plan. */
export type Selection = { kind: 'zone' | 'mirror' | 'obstacle' | 'wall' | 'window' | 'slab'; id: string } | undefined;
