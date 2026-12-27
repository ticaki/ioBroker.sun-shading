import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { OwnPlan } from '../../src/lib/own-plan';
import {
    addSlab,
    addWall,
    addWindow,
    changeOwn,
    hitWall,
    moveOwn,
    moveSlabPoint,
    moveWallEnd,
    pickOwn,
    removeOwn,
    slideWindow,
    snap,
    windowEnds,
    windowOffset,
} from './own-edit.ts';

const empty: OwnPlan = { north: 0, height: 2.5, walls: [], windows: [], slabs: [] };
/** A wall of 4 m along x with a window in its middle, and a slab over the room behind it. */
const plan: OwnPlan = {
    ...empty,
    walls: [{ id: 'wall1', a: [0, 0], b: [4, 0], thickness: 0.3, height: null }],
    windows: [{ id: 'window1', name: 'south', wall: 'wall1', offset: 2, width: 1.2, sill: 0.9, height: 1.2 }],
    slabs: [
        {
            id: 'slab1',
            name: 'ceiling',
            points: [
                [0, 0.5],
                [4, 0.5],
                [4, 3],
                [0, 3],
            ],
            bottom: 2.5,
            top: 2.7,
        },
    ],
};

void describe("drawing a plan of one's own", () => {
    void it('the mouse snaps to the end of a wall before the grid', () => {
        assert.deepEqual(snap(plan, [3.93, 0.06], 0.15), [4, 0]);
        assert.deepEqual(snap(plan, [2.04, 1.27], 0.15), [2, 1.3]);
        // the wall that is moved does not hold its own end
        assert.deepEqual(snap(plan, [3.93, 0.06], 0.15, 'wall1'), [3.9, 0.1]);
    });
    void it('a wall is hit on its whole thickness, with the place along it', () => {
        assert.deepEqual(hitWall(plan, [1.5, 0.14], 0.02), { wall: plan.walls[0], s: 1.5 });
        assert.equal(hitWall(plan, [1.5, 0.3], 0.02), null);
        assert.equal(hitWall(plan, [4.5, 0], 0.02), null);
    });
    void it('a window stays inside its wall', () => {
        const wall = plan.walls[0];
        assert.equal(windowOffset(wall, 1.2, 0.1), 0.6);
        assert.equal(windowOffset(wall, 1.2, 9), 3.4);
        assert.equal(windowOffset(wall, 1.2, 2.337), 2.34);
        // wider than the wall: in its middle
        assert.equal(windowOffset(wall, 6, 1), 2);
        assert.deepEqual(windowEnds(plan, plan.windows[0]), [
            [1.4, 0],
            [2.6, 0],
        ]);
        assert.equal(windowEnds(plan, { ...plan.windows[0], wall: 'gone' }), null);
    });
    void it('what is under the mouse: window before wall before slab', () => {
        assert.deepEqual(pickOwn(plan, [2.2, 0.05], 0.05), { kind: 'window', id: 'window1' });
        assert.deepEqual(pickOwn(plan, [0.5, 0.05], 0.05), { kind: 'wall', id: 'wall1' });
        assert.deepEqual(pickOwn(plan, [2, 2], 0.05), { kind: 'slab', id: 'slab1' });
        assert.equal(pickOwn(plan, [2, -2], 0.05), null);
    });
    void it('new things get ids of their own', () => {
        const wall = addWall(plan, [4, 0], [4, 3]);
        assert.equal(wall.id, 'wall2');
        assert.equal(wall.plan.walls.length, 2);
        assert.equal(addWall(plan, [0, 0], [0.05, 0]).id, undefined);
        const window = addWindow(wall.plan, 'wall2', 0.2);
        assert.equal(window.id, 'window2');
        assert.equal(window.plan.windows[1].offset, 0.6);
        assert.equal(addWindow(plan, 'gone', 1).id, undefined);
        const slab = addSlab(plan, [
            [0, 0],
            [1, 0],
            [1, 1],
        ]);
        assert.equal(slab.id, 'slab2');
        assert.equal(slab.plan.slabs[1].bottom, 2.5);
        assert.equal(
            addSlab(plan, [
                [0, 0],
                [1, 0],
            ]).id,
            undefined,
        );
    });
    void it('a new window in a short wall is as wide as the wall', () => {
        const short = addWall(empty, [0, 0], [0.8, 0]);
        const window = addWindow(short.plan, 'wall1', 0.1).plan.windows[0];
        assert.equal(window.width, 0.8);
        assert.equal(window.offset, 0.4);
    });
    void it('moving a wall, one of its ends, a slab and one of its corners', () => {
        assert.deepEqual(moveOwn(plan, { kind: 'wall', id: 'wall1' }, 0.5, 1).walls[0].a, [0.5, 1]);
        assert.deepEqual(moveOwn(plan, { kind: 'slab', id: 'slab1' }, 1, 1).slabs[0].points[0], [1, 1.5]);
        const shorter = moveWallEnd(plan, 'wall1', 'b', [2, 0]);
        assert.deepEqual(shorter.walls[0].b, [2, 0]);
        // the window is pushed back into the wall
        assert.equal(shorter.windows[0].offset, 1.4);
        assert.equal(moveWallEnd(plan, 'wall1', 'b', [0.01, 0]), plan);
        assert.deepEqual(moveSlabPoint(plan, 'slab1', 2, [5, 4]).slabs[0].points[2], [5, 4]);
    });
    void it('a window slides along its wall and keeps inside it when it gets wider', () => {
        assert.equal(slideWindow(plan, 'window1', [3.9, 1]).windows[0].offset, 3.4);
        const wide = changeOwn(slideWindow(plan, 'window1', [3.9, 1]), { kind: 'window', id: 'window1' }, { width: 2 });
        assert.equal(wide.windows[0].offset, 3);
        assert.equal(changeOwn(plan, { kind: 'wall', id: 'wall1' }, { height: 1 }).walls[0].height, 1);
        assert.equal(changeOwn(plan, { kind: 'slab', id: 'slab1' }, { top: 3 }).slabs[0].top, 3);
    });
    void it('a wall takes its windows with it', () => {
        const without = removeOwn(plan, { kind: 'wall', id: 'wall1' });
        assert.deepEqual([without.walls.length, without.windows.length, without.slabs.length], [0, 0, 1]);
        assert.equal(removeOwn(plan, { kind: 'window', id: 'window1' }).windows.length, 0);
        assert.equal(removeOwn(plan, { kind: 'slab', id: 'slab1' }).slabs.length, 0);
    });
});
