/**
 * When a blind goes into sun protection and when it comes back: one small state machine per blind, without any
 * dependency on ioBroker so it can be tested with made-up times.
 */

export type ShutterPhase = 'idle' | 'waitOn' | 'shading' | 'waitOff' | 'held';

/** What the adapter remembers of a blind; survives a restart. */
export type ShutterMemory = {
    phase: ShutterPhase;
    /** when this phase began (ms) */
    since: number;
    /** where the blind stood before the adapter moved it */
    restore?: number;
    /** when the adapter moved it (ms) */
    moved?: number;
    /** the blind was already further down: nothing was moved, nothing is moved back */
    passive?: boolean;
    /** held: since when the sun is gone (ms) */
    clear?: number;
};

export type ShutterRules = {
    /** position for sun protection and position when open */
    shade: number;
    open: number;
    /** ms the sun must be there before the blind moves, and be gone before it moves back */
    delayOn: number;
    delayOff: number;
    endAction: 'restore' | 'open' | 'none';
    /** a blind this close to a position counts as being there */
    tolerance: number;
    /** ms a blind needs at most to get where it was sent; before that its position says nothing */
    settle: number;
};

export type ShutterInput = {
    now: number;
    /** the sun lies on a zone through a window of this blind, and shading is wanted at all */
    need: boolean;
    /** where the blind stands; undefined = not known */
    position: number | undefined;
};

export type ShutterStep = {
    memory: ShutterMemory;
    /** position to send, if the blind has to move */
    set?: number;
};

export const IDLE: ShutterMemory = { phase: 'idle', since: 0 };

/**
 * A blind at `position` lets more light in than one in sun protection.
 *
 * @param position where the blind stands
 * @param rules how this blind is shaded
 */
function moreOpen(position: number, rules: ShutterRules): boolean {
    return Math.abs(position - rules.open) < Math.abs(rules.shade - rules.open) - rules.tolerance;
}

/**
 * Somebody else moved the blind away from sun protection after it got there.
 *
 * @param memory what is remembered of the blind
 * @param rules how this blind is shaded
 * @param input what is the case now
 */
function movedAway(memory: ShutterMemory, rules: ShutterRules, input: ShutterInput): boolean {
    return (
        !memory.passive &&
        input.position !== undefined &&
        input.now - (memory.moved ?? 0) > rules.settle &&
        Math.abs(input.position - rules.shade) > rules.tolerance
    );
}

/**
 * One look at a blind.
 *
 * @param memory what was remembered at the last look
 * @param rules how this blind is shaded
 * @param input what is the case now
 */
export function shutterStep(memory: ShutterMemory, rules: ShutterRules, input: ShutterInput): ShutterStep {
    const { now, need, position } = input;
    switch (memory.phase) {
        case 'idle':
            if (!need) {
                return { memory };
            }
            return shutterStep({ phase: 'waitOn', since: now }, rules, input);
        case 'waitOn':
            if (!need) {
                return { memory: { phase: 'idle', since: now } };
            }
            if (now - memory.since < rules.delayOn) {
                return { memory };
            }
            if (position !== undefined && !moreOpen(position, rules)) {
                return { memory: { phase: 'shading', since: now, passive: true } };
            }
            return { memory: { phase: 'shading', since: now, restore: position, moved: now }, set: rules.shade };
        case 'shading':
            if (movedAway(memory, rules, input)) {
                // somebody wants it otherwise: hands off until the sun is gone
                return { memory: { phase: 'held', since: now } };
            }
            if (!need) {
                return shutterStep({ ...memory, phase: 'waitOff', since: now }, rules, input);
            }
            return { memory };
        case 'waitOff':
            if (movedAway(memory, rules, input)) {
                return { memory: { phase: 'idle', since: now } };
            }
            if (need) {
                return { memory: { ...memory, phase: 'shading', since: now } };
            }
            if (now - memory.since < rules.delayOff) {
                return { memory };
            }
            if (memory.passive || rules.endAction === 'none') {
                return { memory: { phase: 'idle', since: now } };
            }
            return {
                memory: { phase: 'idle', since: now },
                set: rules.endAction === 'open' ? rules.open : (memory.restore ?? rules.open),
            };
        case 'held':
            if (need) {
                return { memory: memory.clear === undefined ? memory : { phase: 'held', since: memory.since } };
            }
            if (memory.clear === undefined) {
                return shutterStep({ ...memory, clear: now }, rules, input);
            }
            return now - memory.clear >= rules.delayOff ? { memory: { phase: 'idle', since: now } } : { memory };
    }
}

/**
 * What was stored of a blind, checked.
 *
 * @param v what is stored
 */
export function readMemory(v: unknown): ShutterMemory {
    if (typeof v !== 'object' || v === null) {
        return IDLE;
    }
    const m = v as Record<string, unknown>;
    const phase = ['idle', 'waitOn', 'shading', 'waitOff', 'held'].find(p => p === m.phase) as ShutterPhase | undefined;
    const n = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
    if (!phase) {
        return IDLE;
    }
    return {
        phase,
        since: n(m.since) ?? 0,
        restore: n(m.restore),
        moved: n(m.moved),
        passive: m.passive === true ? true : undefined,
        clear: n(m.clear),
    };
}

/**
 * Whether a sensor agrees to shading, with the gap between its two limits so a value around a limit does not flip.
 *
 * @param before what it said before
 * @param value its value now; undefined = not known, nothing changes
 * @param on it agrees from this value on
 * @param off it stops agreeing when the value has passed this one; above `on` the sensor counts the other way round
 */
export function sensorAgrees(before: boolean, value: number | undefined, on: number, off: number): boolean {
    if (value === undefined) {
        return before;
    }
    if (on <= off) {
        // it must stay low: agrees up to `on`, not any more above `off`
        return value <= on ? true : value > off ? false : before;
    }
    return value >= on ? true : value < off ? false : before;
}
