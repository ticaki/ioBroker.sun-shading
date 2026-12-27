import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { V3 } from '../../src/lib/sun';
import {
    floorAt,
    lightPieces,
    mirrorHit,
    mirrorSources,
    outlineArea,
    patchGrid,
    piecesByFloor,
    sunPieces,
    type MirrorPane,
} from './patch-view.ts';

const pane = (z: number): V3[] => [
    [0, 0, z],
    [2, 0, z],
    [2, 1, z],
    [0, 1, z],
];

void describe('patches of sunlight', () => {
    const floors = [
        { id: 'cellar', elevation: -2.6, height: 2.4 },
        { id: 'ground', elevation: 0, height: 2.6 },
        { id: 'upper', elevation: 2.8, height: 2.5 },
    ];
    void it('surface of a window, upright or lying', () => {
        assert.ok(Math.abs(outlineArea(pane(0)) - 2) < 1e-9);
        const lying: V3[] = [
            [0, 3, 0],
            [1, 3, 0],
            [1, 3, 1],
        ];
        assert.ok(Math.abs(outlineArea(lying) - 0.5) < 1e-9);
        assert.equal(outlineArea([]), 0);
    });
    void it('the grid stays as wanted while the points are few enough', () => {
        const windows = [{ outline: pane(0) }, { outline: pane(5) }];
        assert.equal(patchGrid(windows, 0.1, 400), 0.1);
        assert.ok(Math.abs(patchGrid(windows, 0.1, 100) - 0.2) < 1e-9);
        assert.equal(patchGrid([], 0.1, 100), 0.1);
    });
    void it('a point belongs to the highest floor it lies in', () => {
        assert.equal(floorAt(floors, 0), 'ground');
        assert.equal(floorAt(floors, 1.2), 'ground');
        // the sill of a window to the ground, a little under the floor
        assert.equal(floorAt(floors, -0.2), 'ground');
        assert.equal(floorAt(floors, -0.4), 'cellar');
        assert.equal(floorAt(floors, 2.55), 'upper');
        assert.equal(floorAt(floors, 2.8), 'upper');
        // under the roof and under the house
        assert.equal(floorAt(floors, 9), 'upper');
        assert.equal(floorAt(floors, -5), 'cellar');
        assert.equal(floorAt([], 1), undefined);
    });
    // a window of 1 m x 1 m in the wall z = 0, from 1 m to 2 m above the floor; the sun stands 45 degrees high
    const window = {
        outline: [
            [0, 1, 0],
            [1, 1, 0],
            [1, 2, 0],
            [0, 2, 0],
        ] as V3[],
    };
    const k = Math.SQRT1_2;
    const inwards: V3 = [0, -k, k];
    const onFloor = (p: V3): number => p[1] / k;
    const fine = { grid: 0.25, depth: 2, kinkDepth: 2, maxRays: 1e6 };
    const surface = (pieces: { points: V3[] }[]): number => pieces.reduce((sum, p) => sum + outlineArea(p.points), 0);

    void it('light that lies on one surface stays coarse and is exact', () => {
        const { pieces, rays } = sunPieces([window], inwards, { blocked: () => false, landing: onFloor }, fine);
        assert.equal(pieces.length, 16);
        // on the floor the light is as deep as the window is high
        assert.ok(Math.abs(surface(pieces) - 1) < 0.01);
        assert.ok(pieces.every(p => Math.abs(p.y) < 1e-9 && p.window === 0));
        assert.ok(rays <= 2 * (25 + 16));
        assert.deepEqual(Object.keys(piecesByFloor(pieces, floors)), ['ground']);
    });
    void it('a straight edge of shade that runs slanted through the window stays straight', () => {
        // something outside shades everything beyond a slanted line
        const shade = (p: V3): boolean => p[0] + (p[1] - 1) > 0.83;
        const { pieces } = sunPieces([window], inwards, { blocked: shade, landing: onFloor }, fine);
        // on the floor a point lies as deep in the room as it was high in the window
        const beyond = Math.max(...pieces.flatMap(p => p.points.map(q => q[0] + (q[2] - 1) - 0.83)));
        // the smallest cell is 6 cm; the edge is met much better than that
        assert.ok(beyond < 0.004, `the light reaches ${beyond} m into the shade`);
        assert.ok(Math.abs(surface(pieces) - 0.83 ** 2 / 2) < 0.004, `surface ${surface(pieces)}`);
        // without cutting, the edge is only as good as the coarse cells
        const coarse = sunPieces([window], inwards, { blocked: shade, landing: onFloor }, { ...fine, depth: 0 });
        assert.ok(coarse.rays < 200);
        assert.ok(Math.abs(surface(coarse.pieces) - 0.83 ** 2 / 2) < 0.02);
    });
    void it('where the light bends from the floor onto a wall nothing is missing', () => {
        // a wall 1.4 m behind the window: what would land deeper on the floor lands on it
        const bend = (p: V3): number => Math.min(p[1], 1.4) / k;
        const { pieces } = sunPieces([window], inwards, { blocked: () => false, landing: bend }, fine);
        // 0.4 m deep on the floor, 0.6 m high on the wall
        assert.ok(Math.abs(surface(pieces) - 1) < 0.01, `surface ${surface(pieces)}`);
        assert.ok(pieces.every(p => p.points.every(q => q[2] <= 1.4 + 1e-9 && q[1] >= -1e-9)));
    });
    void it('a triangular window keeps its slanted edge', () => {
        const gable = {
            outline: [
                [0, 1, 0],
                [1, 1, 0],
                [0, 2, 0],
            ] as V3[],
        };
        const { pieces } = sunPieces([gable], inwards, { blocked: () => false, landing: onFloor }, fine);
        assert.ok(Math.abs(surface(pieces) - 0.5) < 0.006, `surface ${surface(pieces)}`);
    });
    void it('light through a door does not tear a piece apart, light that lands nowhere is left out', () => {
        const door = (p: V3): number => (p[0] < 0.3 ? 12 : p[1] / k);
        const { pieces } = sunPieces([window], inwards, { blocked: () => false, landing: door }, fine);
        const deep = (p: { points: V3[] }): number[] => p.points.map(q => q[2]);
        assert.ok(pieces.every(p => Math.max(...deep(p)) - Math.min(...deep(p)) < 0.6));
        const none = sunPieces([window], inwards, { blocked: () => false, landing: () => Infinity }, fine);
        assert.equal(none.pieces.length, 0);
        const empty = sunPieces([{ outline: [] }], inwards, { blocked: () => false, landing: onFloor }, fine);
        assert.equal(empty.pieces.length, 0);
    });
    void it('when the rays run out, the light is shown coarser instead of not at all', () => {
        const shade = (p: V3): boolean => p[0] + (p[1] - 1) > 0.83;
        const all = sunPieces([window], inwards, { blocked: shade, landing: onFloor }, fine);
        const few = sunPieces([window], inwards, { blocked: shade, landing: onFloor }, { ...fine, maxRays: 120 });
        assert.ok(few.rays < all.rays / 2);
        assert.ok(Math.abs(surface(few.pieces) - 0.83 ** 2 / 2) < 0.03);
    });

    // a room 3 m deep behind a south wall at z = 0; a mirror of 1 m x 1 m hangs on its back wall and looks south
    const mirror: MirrorPane = { o: [0.5, 1, 3], eu: [1, 0, 0], ev: [0, 1, 0], n: [0, 0, -1], w: 1, h: 1 };
    // the sun stands 15 degrees high in the south
    const low = (15 * Math.PI) / 180;
    const toSun: V3 = [0, Math.sin(low), -Math.cos(low)];
    // light lands on the floor or on the south wall, whatever comes first
    const room = (p: V3, d: V3): number =>
        Math.min(d[1] < 0 ? -p[1] / d[1] : Infinity, d[2] < 0 ? -p[2] / d[2] : Infinity);

    void it('a mirror opposite a south window throws the low sun back into the room', () => {
        const sources = mirrorSources([mirror], toSun, () => true, room);
        assert.equal(sources.length, 1);
        // back towards the window and further down
        const [dx, dy, dz] = sources[0].direction;
        assert.ok(Math.abs(dx) < 1e-9 && Math.abs(dy + Math.sin(low)) < 1e-9 && Math.abs(dz + Math.cos(low)) < 1e-9);
        const { pieces } = lightPieces(sources, fine);
        const points = pieces.flatMap(p => p.points);
        // as wide as the mirror, on its side of the room, nothing under the floor or behind the wall
        assert.ok(points.every(p => p[0] > -1e-6 && p[0] < 1 + 1e-6 && p[2] < 3 && p[2] > -1e-6 && p[1] > -1e-6));
        // the lower edge of the mirror (0.5 m) reaches the floor 1.87 m in front of it, the rest goes on to the wall
        const onFloor = points.filter(p => p[1] < 1e-6).map(p => p[2]);
        assert.ok(Math.abs(Math.max(...onFloor) - (3 - 0.5 / Math.tan(low))) < 0.02);
        const onWall = points.filter(p => p[2] < 1e-6).map(p => p[1]);
        assert.ok(Math.abs(Math.max(...onWall) - (1.5 - 3 * Math.tan(low))) < 0.02);
        // the light is as wide and as high as the mirror, laid over floor and wall
        const high = 1.5 - 3 * Math.tan(low);
        assert.ok(Math.abs(surface(pieces) - (high + (1 - high) / Math.tan(low))) < 0.03, `surface ${surface(pieces)}`);
    });
    void it('a mirror in the shade or lit from behind throws nothing', () => {
        const shade = mirrorSources([mirror], toSun, () => false, room);
        assert.equal(lightPieces(shade, fine).pieces.length, 0);
        const turned: MirrorPane = { ...mirror, n: [0, 0, 1] };
        assert.equal(mirrorSources([turned], toSun, () => true, room).length, 0);
    });
    void it('light that meets a second mirror ends there', () => {
        // across the whole way of the light, 1 m in front of the first one, looking at it
        const second: MirrorPane = { o: [0.5, 0.75, 2], eu: [1, 0, 0], ev: [0, 1, 0], n: [0, 0, 1], w: 3, h: 3 };
        assert.ok(Math.abs(mirrorHit(second, [0.5, 1, 3], [0, 0, -1]) - 1) < 1e-9);
        assert.equal(mirrorHit(second, [0.5, 1, 3], [0, 0, 1]), Infinity);
        assert.equal(mirrorHit(second, [5, 1, 3], [0, 0, -1]), Infinity);
        const sources = mirrorSources([mirror, second], toSun, () => true, room);
        // the second one has the sun behind it, the first one throws onto it and no further
        assert.equal(sources.length, 1);
        assert.equal(lightPieces(sources, fine).pieces.length, 0);
    });
});
