import { expect } from 'chai';
import { readBuilding } from './plan-read';
import { buildScene, type Scene, type SceneOptions } from './scene';
import { sunVector, type V3 } from './sun';
import { groundFloor, projectFile, SOUTH_WINDOW, SQUARE } from './test-house.test';
import { landing, spansOver, trace, traceMirror } from './trace';

type Json = Record<string, unknown>;

function house(floors: Json[], settings: Json = {}, options: Partial<SceneOptions> = {}): Scene {
    return buildScene(readBuilding(projectFile(floors, settings)), options);
}

/**
 * Follows the sun from a point, the sun given by its direction and height in degrees.
 *
 * @param scene the house
 * @param p the point
 * @param azimuth direction of the sun in degrees from north
 * @param elevation height of the sun in degrees
 * @param doorsOpen doors count as open
 */
function look(scene: Scene, p: V3, azimuth: number, elevation: number, doorsOpen = false): ReturnType<typeof trace> {
    return trace(scene, p, sunVector({ azimuth, elevation }, scene.north), { doorsOpen });
}

const SHUT = { doorsOpen: false };

describe('spansOver', () => {
    it('gives where a ray runs over a polygon', () => {
        const spans = spansOver(SQUARE, -1, 2, 1, 0);
        expect(spans).to.have.length(1);
        expect(spans[0][0]).to.be.closeTo(1, 1e-9);
        expect(spans[0][1]).to.be.closeTo(5, 1e-9);
    });

    it('starts at the point if the ray begins inside', () => {
        const [[from, to]] = spansOver(SQUARE, 2, 2, 0, 1);
        expect(from).to.be.lessThan(0.001);
        expect(to).to.be.closeTo(2, 1e-9);
    });

    it('gives nothing beside the polygon and behind the start', () => {
        expect(spansOver(SQUARE, -1, 5, 1, 0)).to.deep.equal([]);
        expect(spansOver(SQUARE, 5, 2, 1, 0)).to.deep.equal([]);
    });
});

describe('trace: a room with a window to the south', () => {
    const scene = house([groundFloor()]);

    it('knows the window', () => {
        expect(scene.windows.map(w => w.key)).to.deep.equal(['eg/w1']);
        expect(scene.windows[0].exterior).to.equal(true);
        expect(scene.warnings).to.deep.equal([]);
    });

    it('the sun in the south reaches a point behind the window, through the window', () => {
        const hit = look(scene, [2, 0.5, 3], 180, 30);
        expect(hit.blocked).to.equal(false);
        expect(hit.through).to.deep.equal(['eg/w1']);
    });

    it('a point too low behind the sill stays in the shade of the wall', () => {
        const hit = look(scene, [2, 0.2, 3], 180, 30);
        expect(hit.blocked).to.equal(true);
        expect(hit.by?.kind).to.equal('wall');
    });

    it('a high sun is stopped by the wall above the window', () => {
        expect(look(scene, [2, 0.5, 3], 180, 60).blocked).to.equal(true);
    });

    it('the sun in the north, east and west does not get in', () => {
        for (const azimuth of [0, 90, 270]) {
            expect(look(scene, [2, 0.5, 3], azimuth, 30).blocked, `azimuth ${azimuth}`).to.equal(true);
        }
    });

    it('the reveal shades: a slanting ray that enters the opening inside leaves the wall beside it', () => {
        // through the inner face at x = 1.56 (in the opening 1.5 … 2.5), through the outer face at x = 1.31
        expect(look(scene, [2.4, 0.5, 3], 220, 30).blocked).to.equal(true);
        // the same ray further to the right stays in the opening all the way
        expect(look(scene, [3.2, 0.5, 3], 220, 30).blocked).to.equal(false);
    });

    it('without a roof the ceiling keeps the sun out from above', () => {
        const hit = look(scene, [2, 0.5, 2], 180, 89);
        expect(hit.blocked).to.equal(true);
        expect(hit.by?.kind).to.equal('ceiling');
    });

    it('north of the plan turns the house under the sun', () => {
        // north to the right in the plan: the wall at the bottom looks east
        const turned = house([groundFloor()], { north: 90 });
        expect(look(turned, [2, 0.5, 3], 90, 30).through).to.deep.equal(['eg/w1']);
        expect(look(turned, [2, 0.5, 3], 180, 30).blocked).to.equal(true);
    });
});

describe('trace: doors and passages', () => {
    const rooms = [
        { id: 'a', name: 'North', points: SQUARE },
        { id: 'b', name: 'South', points: SQUARE.map(([x, z]) => [x, z + 4]) },
    ];
    const window = { id: 'w1', room_id: 'b', edge: 2, offset: 2, width: 1.5, type: 'window', sill: 0.5, height: 1.5 };
    const door = { id: 'd1', room_id: 'a', edge: 2, offset: 2, width: 1, type: 'door', sill: 0, height: 2 };

    it('a door between two rooms is a wall unless doors count as open', () => {
        const scene = house([groundFloor({ rooms, openings: [window, door] })]);
        expect(look(scene, [2, 0.3, 3], 180, 15).blocked).to.equal(true);
        expect(look(scene, [2, 0.3, 3], 180, 15, true).through).to.deep.equal(['eg/w1']);
    });

    it('a passage without a door is always open', () => {
        const scene = house([groundFloor({ rooms, openings: [window, { ...door, style: 'passage' }] })]);
        expect(look(scene, [2, 0.3, 3], 180, 15).through).to.deep.equal(['eg/w1']);
    });

    it('the wall beside the door between the rooms shades', () => {
        const scene = house([groundFloor({ rooms, openings: [window, door] })]);
        expect(look(scene, [0.8, 0.3, 3], 180, 15, true).blocked).to.equal(true);
    });
});

describe('trace: doors and passages in an outer wall', () => {
    // in the middle of the south wall (0.3 m thick): 1 m wide, 2 m high, from x = 1.5 to 2.5
    const door = { id: 'd1', room_id: 'a', edge: 2, offset: 2, width: 1, type: 'door', sill: 0, height: 2 };
    const outer = (more: Json): Scene => house([groundFloor({ openings: [{ ...door, ...more }] })]);

    it('a door without glass is shut, also where doors count as open', () => {
        for (const style of [undefined, 'interior', 'front']) {
            const scene = outer({ style });
            expect(look(scene, [2, 0.5, 3], 180, 15, true).blocked, style).to.equal(true);
            expect(scene.windows, style).to.deep.equal([]);
            expect(scene.passages, style).to.deep.equal([]);
        }
    });

    it('a door of glass is a window, with the blind home3d knows', () => {
        for (const style of ['glass', 'sliding']) {
            const scene = outer({ style, cover: 'cover.terrace' });
            expect(look(scene, [2, 0.5, 3], 180, 15).through, style).to.deep.equal(['eg/d1']);
            expect(scene.windows.map(w => [w.key, w.cover, w.exterior])).to.deep.equal([
                ['eg/d1', 'cover.terrace', true],
            ]);
        }
    });

    it('a passage lets the sun in, but there is no window a blind could hang at', () => {
        const scene = outer({ style: 'passage' });
        const hit = look(scene, [2, 0.5, 3], 180, 15);
        expect(hit.blocked).to.equal(false);
        expect(hit.through).to.deep.equal([]);
        expect(scene.windows).to.deep.equal([]);
        expect(scene.passages.map(p => p.key)).to.deep.equal(['eg/d1']);
    });

    it('a front door with a pane lets the sun in through the pane only', () => {
        // the pane: x from 1.64 to 2.36, y from 1.1 to 1.82, in the leaf at the inner face of the wall
        const scene = outer({ style: 'front_glass' });
        const level = (x: number, y: number): ReturnType<typeof trace> => trace(scene, [x, y, 3], [0, 0, 1], SHUT);
        expect(level(2, 1.5).through).to.deep.equal(['eg/d1']);
        expect(level(2, 1.05).blocked).to.equal(true);
        expect(level(2, 1.85).blocked).to.equal(true);
        expect(level(1.6, 1.5).blocked).to.equal(true);
        expect(level(2.4, 1.5).blocked).to.equal(true);
        expect(scene.windows[0].panes).to.have.length(1);
    });

    it('two leaves have a pane each', () => {
        const scene = outer({ style: 'front_glass', leaves: 2, width: 2 });
        expect(scene.windows[0].panes).to.have.length(2);
        expect(trace(scene, [2, 1.5, 3], [0, 0, 1], SHUT).blocked).to.equal(true);
        expect(trace(scene, [1.5, 1.5, 3], [0, 0, 1], SHUT).blocked).to.equal(false);
        expect(trace(scene, [2.5, 1.5, 3], [0, 0, 1], SHUT).blocked).to.equal(false);
    });

    it('the pane is as deep as the leaf, not as the wall: a leaf at the outer face shades less to the side', () => {
        // 60 degrees from the side: within 0.3 m of wall the ray moves 0.52 m along it
        const slanting: V3 = [Math.sin(Math.PI / 3), 0, Math.cos(Math.PI / 3)];
        const inwards = outer({ style: 'front_glass' });
        const outwards = outer({ style: 'front_glass', swing: 'out' });
        // from the inner face of the wall at x = 1.7: it leaves the leaf at 1.8, and the opening at 2.22
        expect(trace(inwards, [1.7, 1.5, 4], slanting, SHUT).through).to.deep.equal(['eg/d1']);
        // at x = 2.2 the leaf inside lets it through, but it ends on the reveal
        expect(trace(inwards, [2.2, 1.5, 4], slanting, SHUT).blocked).to.equal(true);
        // the leaf outside is met further along: at 1.55 still beside its pane if it hung inside
        expect(trace(inwards, [1.55, 1.5, 4], slanting, SHUT).blocked).to.equal(true);
        expect(trace(outwards, [1.55, 1.5, 4], slanting, SHUT).through).to.deep.equal(['eg/d1']);
    });

    it('the glass beside a front door sits opposite to the hinge, or where it is asked for', () => {
        const lit = (more: Json, x: number): boolean =>
            !trace(outer({ width: 1.4, ...more }), [x, 1, 3], [0, 0, 1], SHUT).blocked;
        // seen from the room, looking south, left is east: larger x; the opening goes from 1.3 to 2.7
        expect(lit({ style: 'sidelight', hinge: 'left' }, 1.45)).to.equal(true);
        expect(lit({ style: 'sidelight', hinge: 'left' }, 2.55)).to.equal(false);
        expect(lit({ style: 'sidelight', hinge: 'right' }, 2.55)).to.equal(true);
        expect(lit({ style: 'sidelight', hinge: 'right' }, 1.45)).to.equal(false);
        expect(lit({ style: 'sidelight', hinge: 'left', sidelight_hinge: true }, 2.55)).to.equal(true);
        for (const x of [1.45, 2.55]) {
            expect(lit({ style: 'sidelights' }, x)).to.equal(true);
        }
        expect(lit({ style: 'sidelights' }, 2)).to.equal(false);
    });

    it('between two rooms a door of glass lets the sun through when it is shut, without being a window', () => {
        const rooms = [
            { id: 'a', name: 'North', points: SQUARE },
            { id: 'b', name: 'South', points: SQUARE.map(([x, z]) => [x, z + 4]) },
        ];
        const window = { ...door, id: 'w1', room_id: 'b', type: 'window', sill: 0.5, height: 1.5, width: 1.5 };
        const between = (style: string): Scene =>
            house([groundFloor({ rooms, openings: [window, { ...door, style }] })]);
        expect(look(between('glass'), [2, 0.3, 3], 180, 15).through).to.deep.equal(['eg/w1']);
        expect(between('glass').windows.map(w => w.key)).to.deep.equal(['eg/w1']);
        // home3d draws a sliding door between two rooms without glass
        expect(look(between('sliding'), [2, 0.3, 3], 180, 15).blocked).to.equal(true);
        expect(look(between('sliding'), [2, 0.3, 3], 180, 15, true).blocked).to.equal(false);
    });
});

describe('trace: what hangs over a window', () => {
    it('a balcony above the window shades what a steeper sun would reach', () => {
        const free = house([groundFloor()]);
        expect(look(free, [2, 0.5, 3], 180, 45).through).to.deep.equal(['eg/w1']);
        const balcony = {
            id: 'og',
            name: 'Upper floor',
            elevation: 2.7,
            height: 2.5,
            rooms: [],
            openings: [],
            outdoor: [
                {
                    id: 'balcony',
                    type: 'balcony',
                    points: [
                        [1, 4.3],
                        [3, 4.3],
                        [3, 5.5],
                        [1, 5.5],
                    ],
                },
            ],
        };
        const hit = look(house([groundFloor(), balcony]), [2, 0.5, 3], 180, 45);
        expect(hit.blocked).to.equal(true);
        expect(hit.by?.kind).to.equal('balcony');
        // a flat sun gets in under it
        expect(look(house([groundFloor(), balcony]), [2, 0.5, 3], 180, 35).blocked).to.equal(false);
    });

    it('the overhang of a roof shades the wall under it', () => {
        const roof = (overhang: number): Json => ({ roof: { type: 'gable', pitch: 30, overhang } });
        // a point outside, 30 cm in front of the south wall, just under the eaves
        const outside: V3 = [2, 2, 4.6];
        expect(look(house([groundFloor()], roof(0)), outside, 180, 80).blocked).to.equal(false);
        const hit = look(house([groundFloor()], roof(0.5)), outside, 180, 80);
        expect(hit.blocked).to.equal(true);
        expect(hit.by?.kind).to.equal('roof');
    });

    it('a gable roof closes the house from above, gables included', () => {
        const scene = house(
            [groundFloor()],
            { roof: { type: 'gable', pitch: 30, overhang: 0.3 } },
            { atticCeiling: false },
        );
        for (const azimuth of [0, 45, 90, 135, 180, 225, 270, 315]) {
            for (const elevation of [50, 70, 89]) {
                expect(look(scene, [2, 0.5, 2], azimuth, elevation).blocked, `${azimuth}/${elevation}`).to.equal(true);
            }
        }
    });
});

describe('trace: a roof window', () => {
    const section = {
        id: 'r',
        x0: -0.3,
        z0: -0.3,
        x1: 4.3,
        z1: 4.3,
        shape: 'gable',
        axis: 'x',
        eave_a: 2.5,
        eave_b: 2.5,
        pitch_a: 45,
        pitch_b: 45,
        base: 2.5,
    };
    // on the south slope: its middle lies over x = 2, z = 3.24 at a height of 3.56 m
    const roofWindow = { id: 'dw', face: 'r:b', u: 1.8, v: 1, w: 1, h: 1, cover: 'cover.dw' };
    const settings = { roof: { type: 'custom', pitch: 45, overhang: 0, sections: [section], windows: [roofWindow] } };

    it('lets the sun in where it stands in line with it', () => {
        const scene = house([groundFloor()], settings, { atticCeiling: false });
        expect(scene.windows.map(w => w.key)).to.include('roof/dw');
        expect(scene.windows.find(w => w.key === 'roof/dw')?.cover).to.equal('cover.dw');
        expect(look(scene, [2, 0.5, 2], 180, 67.9).through).to.deep.equal(['roof/dw']);
    });

    it('the roof beside it shades', () => {
        const scene = house([groundFloor()], settings, { atticCeiling: false });
        const hit = look(scene, [0.6, 0.5, 2], 180, 67.9);
        expect(hit.blocked).to.equal(true);
        expect(hit.by?.kind).to.equal('roof');
        expect(look(scene, [2, 0.5, 2], 0, 67.9).blocked).to.equal(true);
    });

    it('a flat ceiling under the roof keeps the sun of the roof window out of the room', () => {
        const hit = look(house([groundFloor()], settings, { atticCeiling: true }), [2, 0.5, 2], 180, 67.9);
        expect(hit.blocked).to.equal(true);
        expect(hit.by?.kind).to.equal('ceiling');
    });

    it('light that hits the reveal of the roof window lands there, in the thickness of the roof', () => {
        const scene = house([groundFloor()], settings, { atticCeiling: false, roofThickness: 0.4 });
        const window = scene.windows.find(w => w.key === 'roof/dw')!;
        // from the middle of the glass, with a low sun from the east: along the roof, into the side of the opening
        const middle = window.outline.reduce<V3>(
            (sum, q) => [sum[0] + q[0] / 4, sum[1] + q[1] / 4, sum[2] + q[2] / 4],
            [0, 0, 0],
        );
        const toSun = sunVector({ azimuth: 95, elevation: 12 }, scene.north);
        const inwards: V3 = [-toSun[0], -toSun[1], -toSun[2]];
        const t = landing(scene, middle, inwards, { doorsOpen: true });
        const lands: V3 = [middle[0] + inwards[0] * t, middle[1] + inwards[1] * t, middle[2] + inwards[2] * t];
        // on the side of the opening: half a window width (0.5 m) from its middle, not further along the roof
        expect(Math.abs(lands[0] - middle[0])).to.be.closeTo(0.5, 0.01);
        // and inside the roof: less deep than it is thick
        const panel = scene.panels.find(q => q.holes.some(h => h.key === 'roof/dw'))!;
        const depth =
            (middle[0] - lands[0]) * panel.n[0] +
            (middle[1] - lands[1]) * panel.n[1] +
            (middle[2] - lands[2]) * panel.n[2];
        expect(depth).to.be.greaterThan(0);
        expect(depth).to.be.lessThan(0.4);
    });

    it('a thick roof lets less slanting sun through the roof window than a thin one', () => {
        // the sun from the south-east, points across the room under the window
        const lit = (thickness: number): number => {
            const scene = house([groundFloor()], settings, { atticCeiling: false, roofThickness: thickness });
            let n = 0;
            for (let x = 0.1; x < 4; x += 0.02) {
                n += look(scene, [x, 0.5, 2], 130, 60).blocked ? 0 : 1;
            }
            return n;
        };
        const thin = lit(0);
        const thick = lit(0.4);
        expect(thin).to.be.greaterThan(10);
        expect(thick).to.be.greaterThan(0);
        expect(thick).to.be.lessThan(thin);
    });
});

describe('trace: mirrors', () => {
    // on the north wall, looking south
    const mirror = { id: 'm1', type: 'mirror_80', x: 2, z: 0.02, rotation: 0, w: 1, d: 0.04, h: 1.5, mount_y: 0.5 };
    const scene = house([groundFloor({ furniture: [mirror] })]);

    it('furniture that is a mirror is found, by its kind or its name', () => {
        expect(scene.mirrors.map(m => m.key)).to.deep.equal(['eg/m1']);
        expect(scene.mirrors[0].n).to.deep.equal([-0, 0, 1]);
        const named = house([groundFloor({ furniture: [{ ...mirror, type: 'picture', name: 'Spiegel Flur' }] })]);
        expect(named.mirrors).to.have.length(1);
        expect(house([groundFloor({ furniture: [{ ...mirror, type: 'picture' }] })]).mirrors).to.have.length(0);
    });

    it('throws the low sun from the window back into the room', () => {
        const toSun = sunVector({ azimuth: 180, elevation: 10 }, scene.north);
        const hit = traceMirror(scene, [2, 0.6, 2], toSun, scene.mirrors[0], { doorsOpen: false });
        expect(hit?.mirror).to.equal('eg/m1');
        expect(hit?.through).to.deep.equal(['eg/w1']);
        expect(hit?.at[2]).to.be.closeTo(0.04, 1e-6);
        expect(hit?.at[1]).to.be.closeTo(0.6 + 1.96 * Math.tan((10 * Math.PI) / 180), 1e-6);
    });

    it('does not where the ray misses the mirror or the sun does not reach it', () => {
        const opt = { doorsOpen: false };
        const low = sunVector({ azimuth: 180, elevation: 10 }, scene.north);
        // beside the mirror
        expect(traceMirror(scene, [0.5, 0.6, 2], low, scene.mirrors[0], opt)).to.equal(null);
        // a sun too high comes through the window, but lands on the floor before the mirror
        const high = sunVector({ azimuth: 180, elevation: 40 }, scene.north);
        expect(traceMirror(scene, [2, 0.6, 2], high, scene.mirrors[0], opt)).to.equal(null);
        // the sun behind the mirror
        const north = sunVector({ azimuth: 0, elevation: 10 }, scene.north);
        expect(traceMirror(scene, [2, 0.6, 2], north, scene.mirrors[0], opt)).to.equal(null);
    });
});

describe('scene', () => {
    it('a window that sits in no wall is reported', () => {
        const scene = house([groundFloor({ openings: [{ ...SOUTH_WINDOW, room_id: 'missing' }] })]);
        expect(scene.windows).to.deep.equal([]);
        expect(scene.warnings).to.have.length(1);
    });

    it('takes the blind of a window over, "none" is none', () => {
        const blind = (cover: string): string | undefined =>
            house([groundFloor({ openings: [{ ...SOUTH_WINDOW, cover }] })]).windows[0].cover;
        expect(blind('cover.abc')).to.equal('cover.abc');
        expect(blind('none')).to.equal(undefined);
    });
});

describe('scene: floors on top of each other', () => {
    const upper = {
        id: 'og',
        name: 'Upper floor',
        // the plan leaves 35 cm between the ceiling below and this floor
        elevation: 2.85,
        height: 2.5,
        rooms: [{ id: 'b', name: 'Above', points: SQUARE }],
        openings: [],
    };
    const scene = house([groundFloor(), upper]);

    it('the upper floor reaches down to the rooms below, and its outer walls with it', () => {
        const floor = scene.prisms.find(p => p.kind === 'floor' && p.floor === 'og');
        expect(floor?.y0).to.be.closeTo(2.5, 1e-9);
        expect(floor?.y1).to.be.closeTo(2.85, 1e-9);
        const walls = scene.prisms.filter(p => p.kind === 'wall' && p.floor === 'og');
        expect(walls.length).to.be.greaterThan(0);
        expect(walls.every(p => Math.abs(p.y0 - 2.5) < 1e-9)).to.equal(true);
    });

    it('no ray gets through the front of the house between the floors', () => {
        // from outside, level with the gap of the plan, towards the house
        for (const y of [2.52, 2.6, 2.7, 2.84]) {
            const hit = trace(scene, [2, y, 10], [0, 0, -1], { doorsOpen: true }, 9);
            expect(hit.blocked, `height ${y}`).to.equal(true);
        }
    });

    it('a floor with nothing close below keeps its own thickness', () => {
        const floor = house([groundFloor()]).prisms.find(p => p.kind === 'floor');
        expect(floor?.y0).to.be.closeTo(-0.2, 1e-9);
        const far = house([groundFloor(), { ...upper, elevation: 6 }]).prisms.find(
            p => p.kind === 'floor' && p.floor === 'og',
        );
        expect(far?.y0).to.be.closeTo(5.8, 1e-9);
    });
});
