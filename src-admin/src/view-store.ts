import type { SceneShow } from './SceneView';

/** What is shown in the plan and in 3D, as the browser remembers it. */
export interface StoredView {
    roof: SceneShow['roof'];
    ceilings: SceneShow['ceilings'];
    furniture: boolean;
    rays: boolean;
    patches: boolean;
    roofOn: boolean;
    spotlight: boolean;
}

export const DEFAULT_VIEW: StoredView = {
    roof: 'glass',
    ceilings: 'glass',
    furniture: true,
    rays: true,
    patches: true,
    roofOn: true,
    spotlight: false,
};

const KEY = 'sun-shading.view';

/** What was stored, checked; the default for everything that is missing or cannot be read. */
export function parseView(text: string | null): StoredView {
    let stored: Record<string, unknown> = {};
    try {
        const v: unknown = JSON.parse(text ?? '{}');
        stored = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
    } catch {
        // as if nothing was stored
    }
    const flag = (key: 'furniture' | 'rays' | 'patches' | 'roofOn' | 'spotlight'): boolean =>
        typeof stored[key] === 'boolean' ? stored[key] : DEFAULT_VIEW[key];
    return {
        // the roof is hidden by its own tick
        roof: stored.roof === 'solid' ? 'solid' : 'glass',
        ceilings: stored.ceilings === 'solid' || stored.ceilings === 'hidden' ? stored.ceilings : 'glass',
        furniture: flag('furniture'),
        rays: flag('rays'),
        patches: flag('patches'),
        roofOn: flag('roofOn'),
        spotlight: flag('spotlight'),
    };
}

/** The view of the last time; the default if the browser keeps nothing. */
export function loadView(): StoredView {
    try {
        return parseView(window.localStorage.getItem(KEY));
    } catch {
        return DEFAULT_VIEW;
    }
}

/** Remembers the view in this browser. */
export function storeView(view: StoredView): void {
    try {
        window.localStorage.setItem(KEY, JSON.stringify(view));
    } catch {
        // a browser that keeps nothing: the view is only not remembered
    }
}
