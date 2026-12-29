import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    alongSegment,
    paneEnds,
    paneNormal,
    pointInPolygon,
    rotationTowards,
    boxCorners,
    boxRotationTowards,
    boxFromDrag,
    fitView,
    fromLocal,
    handlePoint,
    hitHandle,
    moveBox,
    panBy,
    pinchView,
    pointInBox,
    resizeBox,
    toLocal,
    toScreen,
    toWorld,
    turnPoint,
    zoomAt,
    type Box,
    type Point,
} from './plan-geometry.ts';

const near = (a: Point, b: Point, eps = 1e-9): void => {
    assert.ok(Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps, `${a.join()} != ${b.join()}`);
};

void describe('view of the plan', () => {
    void it('mouse and plan are converted there and back', () => {
        const view = { x: -2, z: 3, scale: 40 };
        near(toScreen(view, [1, 4]), [120, 40]);
        near(toWorld(view, toScreen(view, [1.25, -7])), [1.25, -7]);
    });
    void it('zooming keeps the point under the mouse', () => {
        const view = { x: 0, z: 0, scale: 50 };
        const mouse: Point = [200, 100];
        const before = toWorld(view, mouse);
        const zoomed = zoomAt(view, mouse, 1.5);
        assert.equal(zoomed.scale, 75);
        near(toWorld(zoomed, mouse), before);
        assert.equal(zoomAt(view, mouse, 1000).scale, 800);
        assert.equal(zoomAt(view, mouse, 0.0001).scale, 5);
    });
    void it('panning moves the plan with the mouse', () => {
        const view = panBy({ x: 0, z: 0, scale: 50 }, 100, -50);
        near(toScreen(view, [0, 0]), [100, -50]);
    });
    void it('two fingers zoom and move the plan, what is under them stays there', () => {
        const view = { x: -2, z: 3, scale: 50 };
        const from: [Point, Point] = [
            [100, 100],
            [200, 100],
        ];
        const to: [Point, Point] = [
            [80, 150],
            [280, 150],
        ];
        const pinched = pinchView(view, from, to);
        assert.equal(pinched.scale, 100);
        near(toWorld(pinched, to[0]), toWorld(view, from[0]));
        near(toWorld(pinched, to[1]), toWorld(view, from[1]));
    });
    void it('two fingers on the same spot do not break the view', () => {
        const spot: [Point, Point] = [
            [100, 100],
            [100, 100],
        ];
        const view = { x: 0, z: 0, scale: 50 };
        assert.deepEqual(pinchView(view, spot, spot), view);
    });
    void it('an area is fitted into the middle', () => {
        const view = fitView([0, 0, 10, 5], 500, 500, 0);
        assert.equal(view.scale, 50);
        near(toScreen(view, [5, 2.5]), [250, 250]);
    });
});

void describe('boxes in the plan', () => {
    const box: Box = { x: 2, z: 1, w: 4, d: 2, rotation: 90 };
    void it('corners turn clockwise as the plan shows it, like in the adapter', () => {
        // z points down in the plan: the corner up left goes up right
        near(boxCorners(box)[0], [3, -1], 1e-9);
        near(boxCorners({ ...box, rotation: 0 })[0], [0, 0]);
    });
    void it('local frame there and back', () => {
        const turned = { ...box, rotation: 33 };
        near(fromLocal(turned, toLocal(turned, [0.3, -4])), [0.3, -4]);
        assert.ok(pointInBox(turned, fromLocal(turned, [1.9, 0.9])));
        assert.ok(!pointInBox(turned, fromLocal(turned, [2.1, 0])));
    });
    void it('a handle is found within reach only', () => {
        const flat = { ...box, rotation: 0 };
        assert.deepEqual(hitHandle(flat, [4.05, 2.02], 0.1), [1, 1]);
        assert.deepEqual(hitHandle(flat, [2, 0.05], 0.1), [0, -1]);
        assert.equal(hitHandle(flat, [2, 1], 0.1), null);
    });
    void it('resizing keeps the opposite side, also when turned', () => {
        const flat = { ...box, rotation: 0 };
        assert.deepEqual(resizeBox(flat, [1, 0], [6, 9]), { x: 3, z: 1, w: 6, d: 2, rotation: 0 });
        assert.deepEqual(resizeBox(flat, [-1, -1], [1, -1]), { x: 2.5, z: 0.5, w: 3, d: 3, rotation: 0 });
        const turned = { ...box, rotation: 30 };
        const fixed = handlePoint(turned, [-1, -1]);
        const grown = resizeBox(turned, [1, 1], fromLocal(turned, [3, 2]));
        near(handlePoint(grown, [-1, -1]), fixed, 0.011);
        assert.equal(grown.w, 5);
        assert.equal(grown.d, 3);
    });
    void it('a side cannot be dragged through the opposite one', () => {
        const flat = { ...box, rotation: 0 };
        const small = resizeBox(flat, [1, 0], [-50, 0]);
        assert.equal(small.w, 0.05);
        near([small.x - small.w / 2, 0], [0, 0], 0.011);
    });
    void it('moving and dragging open', () => {
        assert.deepEqual(moveBox(box, [0, 0], [0.5, -0.25]), { ...box, x: 2.5, z: 0.75 });
        assert.deepEqual(boxFromDrag([3, 1], [1, 2]), { x: 2, z: 1.5, w: 2, d: 1, rotation: 0 });
        assert.equal(boxFromDrag([1, 1], [1.01, 3]), null);
    });
});

void describe('mirrors in the plan', () => {
    void it('at rotation 0 a mirror lies along x and looks downwards', () => {
        const pane = { x: 1, z: 2, w: 2, rotation: 0 };
        near(paneNormal(pane), [0, 1]);
        near(paneEnds(pane)[0], [0, 2]);
        near(paneEnds(pane)[1], [2, 2]);
        // clockwise as the plan shows it: after a quarter turn it looks to the left
        near(paneNormal({ rotation: 90 }), [-1, 0]);
    });
    void it('turning it towards the mouse, in steps', () => {
        const pane = { x: 1, z: 2 };
        assert.equal(rotationTowards(pane, [1, 5]), 0);
        assert.equal(rotationTowards(pane, [-3, 2]), 90);
        assert.equal(rotationTowards(pane, [1, -1]), 180);
        assert.equal(rotationTowards(pane, [4, 2.1]), 270);
        assert.equal(rotationTowards(pane, [1, 2]), 0);
        for (const rotation of [0, 35, 90, 200, 355]) {
            const [nx, nz] = paneNormal({ rotation });
            assert.equal(rotationTowards(pane, [1 + nx * 3, 2 + nz * 3]), rotation);
        }
    });
    void it('a box turns so that its upper side looks to the mouse', () => {
        const box: Box = { x: 1, z: 2, w: 2, d: 1, rotation: 0 };
        assert.deepEqual(turnPoint(box, 0.5), [1, 1]);
        assert.equal(boxRotationTowards(box, [1, 0]), 0);
        assert.equal(boxRotationTowards(box, [4, 2]), 90);
        assert.equal(boxRotationTowards(box, [1, 5]), 180);
        assert.equal(boxRotationTowards(box, [-3, 2.1]), 270);
        // nothing to look to: it stays as it is
        assert.equal(boxRotationTowards({ ...box, rotation: 40 }, [1, 2]), 40);
        for (const rotation of [0, 35, 90, 200, 355]) {
            const turned = { ...box, rotation };
            assert.equal(boxRotationTowards(box, turnPoint(turned, 0.7)), rotation);
        }
    });
    void it('a point along a line and in a polygon', () => {
        assert.deepEqual(alongSegment([0, 0], [4, 0], [1, 0.5]), { s: 1, distance: 0.5, length: 4 });
        assert.equal(alongSegment([0, 0], [4, 0], [6, 0]).s, 4);
        assert.equal(alongSegment([0, 0], [4, 0], [6, 0]).distance, 2);
        const square: Point[] = [
            [0, 0],
            [2, 0],
            [2, 2],
            [0, 2],
        ];
        assert.ok(pointInPolygon([1, 1], square));
        assert.ok(!pointInPolygon([3, 1], square));
    });
});
