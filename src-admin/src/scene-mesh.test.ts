import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { WallShape } from '../../src/lib/scene';
import {
    ceilingMesh,
    leafMesh,
    meshArea,
    meshBox,
    panelMesh,
    polygonMesh,
    prismMesh,
    triangulate,
    wallMesh,
    type P2,
} from './scene-mesh.ts';

const close = (a: number, b: number, eps = 1e-6): void => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const square: P2[] = [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
];

/** A straight wall from (0, 0) along x, 0.2 thick, with a level or a given top. */
type TestWall = { footprint: P2[]; y0: number; y1: number; wall: WallShape };

function wall(
    holes: { s0: number; s1: number; y0: number; y1: number }[],
    top = (_s: number): number => 2.5,
): TestWall {
    const cols = 5;
    const step = 1;
    const line = Array.from({ length: cols }, (_, i) => top(i * step));
    return {
        footprint: [
            [0, -0.1],
            [4, -0.1],
            [4, 0.1],
            [0, 0.1],
        ] as P2[],
        y0: 0,
        y1: Math.max(...line),
        wall: {
            a: [0, 0] as P2,
            ax: [1, 0] as P2,
            s0: 0,
            step,
            rows: [0.1, 0, -0.1],
            top: [line, line, line],
            holes: holes.map(h => ({ ...h, key: 'f/w', kind: 'window' as const })),
            exterior: true,
        },
    };
}

/** Area of the triangles of a mesh that lie in the plane z = at. */
function faceArea(mesh: number[], at: number): number {
    const face: number[] = [];
    for (let i = 0; i < mesh.length; i += 9) {
        if ([2, 5, 8].every(k => Math.abs(mesh[i + k] - at) < 1e-9)) {
            face.push(...mesh.slice(i, i + 9));
        }
    }
    return meshArea(face);
}

void describe('leaf of a door', () => {
    const w = wall([{ s0: 1, s1: 2, y0: 0, y1: 2 }]);
    const hole = { ...w.wall.holes[0], kind: 'door' as const };
    const leaf = { d0: 0.04, d1: 0.1, glass: [{ s0: 1.2, s1: 1.8, y0: 1, y1: 1.5 }] };
    void it('has its two faces with the glass left open, as thick as the leaf', () => {
        const mesh = leafMesh(w, { ...hole, leaf });
        close(faceArea(mesh, 0.04), 2 - 0.3);
        close(faceArea(mesh, 0.1), 2 - 0.3);
        const [x0, y0, z0, x1, y1, z1] = meshBox(mesh);
        [x0, y0, z0, x1, y1, z1].forEach((v, k) => close(v, [1, 0, 0.04, 2, 2, 0.1][k]));
    });
    void it('there is none in a window or a passage', () => {
        assert.deepEqual(leafMesh(w, hole), []);
    });
});

void describe('triangles of the scene', () => {
    void it('a polygon with a hole keeps its area', () => {
        const hole: P2[] = [
            [1, 1],
            [2, 1],
            [2, 2],
            [1, 2],
        ];
        const area = (t: [P2, P2, P2][]): number =>
            t.reduce(
                (s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2,
                0,
            );
        close(area(triangulate(square)), 12);
        close(area(triangulate([...square, square[0]], [hole])), 11);
        assert.deepEqual(
            triangulate([
                [0, 0],
                [1, 1],
            ]),
            [],
        );
    });
    void it('an upright body has two caps and its sides', () => {
        const mesh = prismMesh(square, 1, 3);
        close(meshArea(mesh), 2 * 12 + 14 * 2);
        assert.deepEqual(meshBox(mesh), [0, 1, 0, 4, 3, 3]);
        close(meshArea(prismMesh(square, 1, 1)), 24);
    });
    void it('a wall without openings is its box without the bottom', () => {
        const mesh = wallMesh(wall([]));
        close(faceArea(mesh, 0.1), 10, 1e-3);
        close(faceArea(mesh, -0.1), 10, 1e-3);
        // two faces, top, two ends
        close(meshArea(mesh), 20 + 0.8 + 1, 1e-2);
        const box = meshBox(mesh);
        close(box[4], 2.5);
        close(box[3], 4);
    });
    void it('a window is cut out of both faces and gets reveals', () => {
        const mesh = wallMesh(wall([{ s0: 1, s1: 2.5, y0: 1, y1: 2 }]));
        close(faceArea(mesh, 0.1), 10 - 1.5, 1e-3);
        close(faceArea(mesh, -0.1), 10 - 1.5, 1e-3);
        // reveals all around: 2 * (1.5 + 1) * 0.2
        close(meshArea(mesh), 2 * 8.5 + 0.8 + 1 + 1, 1e-2);
    });
    void it('a door reaches the floor, two openings above each other both stay open', () => {
        const door = wallMesh(wall([{ s0: 1, s1: 2, y0: 0, y1: 2 }]));
        close(faceArea(door, 0.1), 10 - 2, 1e-3);
        const two = wallMesh(
            wall([
                { s0: 1, s1: 2, y0: 0, y1: 1 },
                { s0: 1, s1: 2, y0: 1.5, y1: 2 },
            ]),
        );
        close(faceArea(two, 0.1), 10 - 1.5, 1e-3);
    });
    void it('under a roof the wall and its window end at the slope', () => {
        // top falls from 2.5 at s = 2 to 0.5 at s = 4
        const top = (s: number): number => (s <= 2 ? 2.5 : 2.5 - (s - 2));
        const plain = wallMesh(wall([], top));
        close(faceArea(plain, 0.1), 5 + 3, 1e-3);
        close(meshBox(plain)[4], 2.5);
        const cut = wallMesh(wall([{ s0: 3, s1: 4, y0: 0, y1: 2 }], top));
        // the opening is as high as the wall there: 1.5 at s = 3 down to 0.5
        close(faceArea(cut, 0.1), 8 - 1, 1e-3);
    });
    void it('mitred ends follow the footprint', () => {
        const w = wall([]);
        w.footprint = [
            [0.1, -0.1],
            [4, -0.1],
            [4, 0.1],
            [-0.1, 0.1],
        ];
        w.wall.s0 = -0.1;
        w.wall.step = 4.1 / 4;
        const mesh = wallMesh(w);
        close(faceArea(mesh, 0.1), 4.1 * 2.5, 2e-3);
        close(faceArea(mesh, -0.1), 3.9 * 2.5, 2e-3);
    });
    void it('a ceiling under a slope is left out where the roof is lower', () => {
        const flat = { footprint: square, y0: 2.5, y1: 2.55, box: [0, 0, 4, 3] as [number, number, number, number] };
        close(meshArea(ceilingMesh(flat)), 24 + 14 * 0.05);
        // roof rises with x: 2 at the wall, above the ceiling from x = 1 on
        const under = (x: number): number => 2 + x * 0.5;
        const mesh = ceilingMesh({ ...flat, under }, 0.25);
        close(meshArea(mesh), 2 * 3 * 3, 0.4);
        assert.ok(meshBox(mesh)[0] >= 0.74);
        close(meshArea(ceilingMesh({ ...flat, under: () => 5 })), 24 + 14 * 0.05);
    });
    void it('a roof face keeps its window open and has its thickness', () => {
        const panel = {
            o: [0, 3, 0] as [number, number, number],
            eu: [1, 0, 0] as [number, number, number],
            ev: [0, 0, 1] as [number, number, number],
            n: [0, 1, 0] as [number, number, number],
            pts: square,
            thickness: 0.2,
            holes: [
                {
                    key: 'roof/w',
                    pts: [
                        [1, 1],
                        [2, 1],
                        [2, 2],
                        [1, 2],
                    ] as P2[],
                },
            ],
        };
        const mesh = panelMesh(panel);
        close(meshArea(mesh), 2 * 11 + 14 * 0.2 + 4 * 0.2);
        assert.deepEqual(meshBox(mesh), [0, 2.8, 0, 4, 3, 3]);
        close(meshArea(panelMesh({ ...panel, thickness: 0, holes: [] })), 12);
    });
    void it('a pane in space', () => {
        const mesh = polygonMesh([
            [0, 0, 0],
            [2, 0, 0],
            [2, 1, 1],
            [0, 1, 1],
        ]);
        close(meshArea(mesh), 2 * Math.SQRT2);
        assert.deepEqual(
            polygonMesh([
                [0, 0, 0],
                [1, 0, 0],
                [2, 0, 0],
            ]),
            [],
        );
    });
});
