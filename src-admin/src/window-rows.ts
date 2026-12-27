/** Pure helpers for the table of the blinds: what is stored per window and what home3d knows about it. No React. */

import type { CoverLink } from '../../src/lib/plan-read';
import type { WindowSetting } from '../../src/lib/settings';

export const NO_BLIND: WindowSetting = { setId: '', actualId: '', shade: null, enabled: true };

/** What is stored for a window, or what counts if nothing is. */
export function settingOf(windows: Record<string, WindowSetting>, key: string): WindowSetting {
    return windows[key] ?? NO_BLIND;
}

/**
 * The settings with one window changed.
 *
 * @param windows what is stored
 * @param key key of the window
 * @param patch what changes
 */
export function changeWindow(
    windows: Record<string, WindowSetting>,
    key: string,
    patch: Partial<WindowSetting>,
): Record<string, WindowSetting> {
    return { ...windows, [key]: { ...settingOf(windows, key), ...patch } };
}

/**
 * Fills in the states home3d has for the blind of a window, where nothing is entered yet.
 *
 * @param windows what is stored
 * @param plan the windows of the plan with the entity of their blind
 * @param covers the blinds home3d knows
 * @returns the new settings and how many windows got a state
 */
export function takeOver(
    windows: Record<string, WindowSetting>,
    plan: readonly { key: string; cover?: string }[],
    covers: readonly CoverLink[],
): { windows: Record<string, WindowSetting>; filled: number } {
    const next = { ...windows };
    let filled = 0;
    for (const w of plan) {
        const link = w.cover ? covers.find(c => c.entity === w.cover) : undefined;
        if (!link) {
            continue;
        }
        const now = settingOf(next, w.key);
        const setId = now.setId || link.set || '';
        // a state to read from only makes sense with one to write to
        const actualId = now.actualId || (setId && link.actual && link.actual !== setId ? link.actual : '');
        if (setId !== now.setId || actualId !== now.actualId) {
            next[w.key] = { ...now, setId, actualId };
            filled++;
        }
    }
    return { windows: next, filled };
}

/** What of a window of the plan its name is made of. */
export type TitledWindow = { name: string; roomName?: string; roof: boolean };

/**
 * A name that tells the windows of a house apart: the room (or the roof) before the name of the opening, which
 * often is nothing but its id.
 *
 * @param window the window of the plan
 * @param roof how the roof is called, for roof windows
 */
export function windowTitle(window: TitledWindow, roof: string): string {
    const place = window.roof ? roof : (window.roomName ?? '');
    // a name that already says where it is needs no room in front of it
    return place && !window.name.toLowerCase().startsWith(place.toLowerCase())
        ? `${place} – ${window.name}`
        : window.name;
}

/** Keys that are stored but belong to no window of the plan. */
export function strayKeys(windows: Record<string, WindowSetting>, plan: readonly { key: string }[]): string[] {
    return Object.keys(windows)
        .filter(key => !plan.some(w => w.key === key))
        .sort();
}

/** The settings without some keys. */
export function withoutKeys(
    windows: Record<string, WindowSetting>,
    keys: readonly string[],
): Record<string, WindowSetting> {
    return Object.fromEntries(Object.entries(windows).filter(([key]) => !keys.includes(key)));
}

/**
 * Switches off every window of the plan that has no state for its blind: the adapter then leaves it out, it gets no
 * states of its own.
 *
 * @param windows what is stored
 * @param plan the windows of the plan
 * @returns the new settings and how many windows were switched off
 */
export function ignoreWithoutBlind(
    windows: Record<string, WindowSetting>,
    plan: readonly { key: string }[],
): { windows: Record<string, WindowSetting>; changed: number } {
    const next = { ...windows };
    let changed = 0;
    for (const w of plan) {
        const now = settingOf(next, w.key);
        if (!now.setId && now.enabled) {
            next[w.key] = { ...now, enabled: false };
            changed++;
        }
    }
    return { windows: next, changed };
}

/**
 * Switches every window of the plan on again.
 *
 * @param windows what is stored
 * @param plan the windows of the plan
 */
export function watchAll(
    windows: Record<string, WindowSetting>,
    plan: readonly { key: string }[],
): Record<string, WindowSetting> {
    const next = { ...windows };
    for (const w of plan) {
        const now = settingOf(next, w.key);
        if (!now.enabled) {
            next[w.key] = { ...now, enabled: true };
        }
    }
    return next;
}
