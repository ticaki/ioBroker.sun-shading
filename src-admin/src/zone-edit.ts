/**
 * Pure helpers for the lists of zones and of mirrors: adding, changing, copying, with ids that stay unique. No React.
 */

/** What a zone and a mirror have in common. */
export type Item = { id: string; name: string; x: number; z: number };

/** Checks one stored entry and gives it an id no other has; the adapter's own check is handed in. */
export type ReadItem<T extends Item> = (v: unknown, used: Set<string>) => T | null;

const cm = (v: number): number => Math.round(v * 100) / 100;

/** All zones through the check of the adapter; what it does not take is left out. */
function checked<T extends Item>(zones: readonly unknown[], read: ReadItem<T>): T[] {
    const used = new Set<string>();
    return zones.map(z => read(z, used)).filter(z => z !== null);
}

/**
 * The list with one zone changed. Unchanged if the adapter would not take the zone like that (a box must have a
 * size in two directions).
 *
 * @param zones the zones so far
 * @param id the zone that changes
 * @param patch what changes
 * @param read check of the adapter
 */
export function changeZone<T extends Item>(zones: readonly T[], id: string, patch: Partial<T>, read: ReadItem<T>): T[] {
    const index = zones.findIndex(z => z.id === id);
    if (index < 0 || !read({ ...zones[index], ...patch, id }, new Set())) {
        return [...zones];
    }
    return checked(
        zones.map(z => (z.id === id ? { ...z, ...patch, id } : z)),
        read,
    );
}

/**
 * The list with a new zone at its end, and the id it got.
 *
 * @param zones the zones so far
 * @param zone the new one; it gets an id with a number
 * @param read check of the adapter
 */
export function addZone<T extends Item>(
    zones: readonly T[],
    zone: Omit<T, 'id'>,
    read: ReadItem<T>,
): { zones: T[]; id: string | undefined } {
    const next = checked([...zones, { ...zone, id: '' }], read);
    return { zones: next, id: next.length > zones.length ? next[next.length - 1].id : undefined };
}

/**
 * The list with a copy of a zone behind it, moved a little so that both can be seen.
 *
 * @param zones the zones so far
 * @param id the zone to copy
 * @param name name of the copy
 * @param read check of the adapter
 */
export function duplicateZone<T extends Item>(
    zones: readonly T[],
    id: string,
    name: string,
    read: ReadItem<T>,
): { zones: T[]; id: string | undefined } {
    const index = zones.findIndex(z => z.id === id);
    if (index < 0) {
        return { zones: [...zones], id: undefined };
    }
    const source = zones[index];
    // through json, so that the copy shares no list with its original
    const copy = {
        ...(JSON.parse(JSON.stringify(source)) as T),
        id: '',
        name,
        x: cm(source.x + 0.3),
        z: cm(source.z + 0.3),
    };
    // read at the end of the list, so that it takes no id of a zone behind the original
    const next = checked([...zones, copy], read);
    if (next.length <= zones.length) {
        return { zones: next, id: undefined };
    }
    const [added] = next.splice(-1);
    next.splice(index + 1, 0, added);
    return { zones: next, id: added.id };
}

/** A name with a number that no zone has yet: "Zone 3". */
export function freeName(zones: readonly Pick<Item, 'name'>[], base: string): string {
    for (let n = zones.length + 1; ; n++) {
        const name = `${base} ${n}`;
        if (!zones.some(z => z.name === name)) {
            return name;
        }
    }
}
