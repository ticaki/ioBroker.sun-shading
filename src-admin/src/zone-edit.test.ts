import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Zone } from '../../src/lib/zones';
import { addZone, changeZone, duplicateZone, freeName, type ReadItem } from './zone-edit.ts';

type Z = Zone;

/** Stands in for the check of the adapter: an id from the name, unique, and a box needs a size. */
const read: ReadItem<Z> = (v, used) => {
    const z = v as Z;
    if (!(z.w > 0) || !(z.d > 0)) {
        return null;
    }
    const base = (z.id || z.name).replace(/[^A-Za-z0-9_-]+/g, '_');
    let id = base;
    for (let i = 2; used.has(id); i++) {
        id = `${base}_${i}`;
    }
    used.add(id);
    return { ...z, id };
};

const zone = (name: string, id = name): Z => ({
    id,
    name,
    floor: 'f',
    x: 1,
    z: 2,
    w: 1,
    d: 1,
    rotation: 0,
    bottom: 0,
    top: 0.5,
    windows: ['f/w1'],
    minShare: 5,
    enabled: true,
});

void describe('list of zones', () => {
    const zones = [zone('sofa'), zone('desk')];
    void it('a change keeps the id, also when the name changes', () => {
        const next = changeZone(zones, 'sofa', { name: 'Couch', w: 2 }, read);
        assert.deepEqual(
            next.map(z => [z.id, z.name, z.w]),
            [
                ['sofa', 'Couch', 2],
                ['desk', 'desk', 1],
            ],
        );
    });
    void it('a change the adapter would not take is not made', () => {
        assert.deepEqual(changeZone(zones, 'sofa', { w: 0 }, read), zones);
        assert.deepEqual(changeZone(zones, 'nothing', { w: 3 }, read), zones);
    });
    void it('a new zone gets an id of its own', () => {
        const { id: _id, ...rest } = zone('sofa');
        const added = addZone(zones, rest, read);
        assert.equal(added.id, 'sofa_2');
        assert.equal(added.zones.length, 3);
        assert.equal(addZone(zones, { ...rest, w: 0 }, read).id, undefined);
    });
    void it('a copy stands behind its original and shares nothing with it', () => {
        const copied = duplicateZone(zones, 'sofa', 'sofa copy', read);
        assert.deepEqual(
            copied.zones.map(z => z.id),
            ['sofa', 'sofa_copy', 'desk'],
        );
        assert.equal(copied.id, 'sofa_copy');
        assert.notEqual(copied.zones[1].windows, zones[0].windows);
        assert.equal(copied.zones[1].x, 1.3);
        assert.equal(duplicateZone([{ ...zones[0], z: 3.55 }], 'sofa', 'c', read).zones[1].z, 3.85);
    });
    void it('a copy takes no id away from a zone behind its original', () => {
        // the second zone was renamed, its id is still the one the name of the copy would give
        const renamed = [zones[0], { ...zones[1], id: 'Zone_3' }];
        const copied = duplicateZone(renamed, 'sofa', 'Zone 3', read);
        assert.deepEqual(
            copied.zones.map(z => z.id),
            ['sofa', 'Zone_3_2', 'Zone_3'],
        );
    });
    void it('a free name', () => {
        assert.equal(freeName(zones, 'Zone'), 'Zone 3');
        assert.equal(freeName([...zones, zone('Zone 3')], 'Zone'), 'Zone 4');
    });
});
