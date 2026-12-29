/** Pure helpers for the table of the sensors: the rows as they are stored, also while one is still empty. No React. */

import type { SensorPlace } from '../../src/lib/sensor-light';

/** A row of the table; like a sensor of the adapter, but its state may still be missing. */
export type SensorRow = {
    id: string;
    name: string;
    on: number;
    off: number;
    windows: string[];
    enabled: boolean;
    place?: SensorPlace;
    covered?: boolean;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const number = (v: unknown): number => {
    const n = typeof v === 'string' && v.trim() ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : 0;
};

/**
 * The rows that are stored. Unlike the adapter this keeps a row without a state: the user is still filling it in.
 *
 * @param stored what is stored as sensors
 */
export function sensorRows(stored: unknown): SensorRow[] {
    return (Array.isArray(stored) ? stored : []).filter(isRecord).map(s => ({
        id: typeof s.id === 'string' ? s.id.trim() : '',
        name: typeof s.name === 'string' ? s.name : '',
        on: number(s.on),
        off: number(s.off ?? s.on),
        windows: Array.isArray(s.windows) ? s.windows.filter(k => typeof k === 'string' && k).map(k => String(k)) : [],
        enabled: s.enabled !== false,
        // checked where it is used, by readSensorPlace()
        ...(isRecord(s.place) && { place: s.place as SensorPlace }),
        ...(s.covered === true && { covered: true }),
    }));
}

/** A row that is new. */
export function newSensor(id = '', name = ''): SensorRow {
    return { id, name, on: 0, off: 0, windows: [], enabled: true };
}

/** The rows with one changed. */
export function changeSensor(rows: readonly SensorRow[], index: number, patch: Partial<SensorRow>): SensorRow[] {
    return rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
}

/** Limits for a light sensor in lux that tells whether the sun shines; checked with the values of a weather station. */
export const SUN_LUX = { on: 50000, off: 30000 };
/** The same for one behind a window and a blind, where its value counts as it is. */
export const COVERED_LUX = { on: 10000, off: 5000 };

/** The unit of a state is lux. */
export function isLux(unit: unknown): boolean {
    return typeof unit === 'string' && /^(lx|lux)$/i.test(unit.trim());
}

/** What the adapter stores about its sensors: per state whether it agrees. */
export function readSaid(val: unknown): Record<string, boolean> {
    try {
        const said: unknown = JSON.parse(String(val));
        return isRecord(said)
            ? Object.fromEntries(Object.entries(said).filter((e): e is [string, boolean] => typeof e[1] === 'boolean'))
            : {};
    } catch {
        return {};
    }
}

/** The sensor counts the other way round: its value must stay under a limit. */
export function isInverted(row: Pick<SensorRow, 'on' | 'off'>): boolean {
    return row.on <= row.off && (row.on !== 0 || row.off !== 0);
}

/**
 * The state home3d uses for sunlight in a plan, with its name there. Undefined if none is set or it is not known.
 *
 * @param data content of the project file of home3d
 * @param plan id of the plan; empty = the first one
 */
export function sunlightState(data: unknown, plan: string): { id: string; name: string } | undefined {
    const plans = isRecord(data) && isRecord(data.plans) ? data.plans : {};
    const chosen = isRecord(plans[plan]) ? plans[plan] : Object.values(plans).find(isRecord);
    const building = chosen && isRecord(chosen.building) ? chosen.building : undefined;
    const settings = building && isRecord(building.settings) ? building.settings : undefined;
    const entity = settings?.sunlight_entity;
    if (typeof entity !== 'string' || !entity) {
        return undefined;
    }
    const mappings = isRecord(data) && Array.isArray(data.mappings) ? data.mappings : [];
    const mapping = mappings.filter(isRecord).find(m => m.entity_id === entity);
    const id = mapping && typeof mapping.state === 'string' ? mapping.state.trim() : '';
    return id ? { id, name: typeof mapping?.name === 'string' && mapping.name ? mapping.name : entity } : undefined;
}
