import { expect } from 'chai';
import { readBuilding, readCovers, planChoices, PlanError } from './plan-read';
import { buildScene } from './scene';
import { ownMirror, trackedMirrors } from './mirrors';
import { buildOwnScene, OWN_FLOOR, readOwnPlan } from './own-plan';
import { readSettings, readZone, rhythm, safeId } from './settings';
import { sunPosition, sunVector } from './sun';
import { groundFloor, projectFile } from './test-house.test';
import { pointsLight, zoneCorners, zoneLight, zonePoints, zoneWindows, type Zone } from './zones';

const ZONE: Zone = {
    id: 'desk',
    name: 'Desk',
    floor: 'eg',
    x: 2,
    z: 3,
    w: 1,
    d: 0.6,
    rotation: 0,
    bottom: 0,
    top: 0.75,
    windows: [],
    minShare: 0,
    enabled: true,
};

describe('sunPosition', () => {
    it('stands in the south at noon, as high as the season has it', () => {
        // Berlin, true noon is at 11:06 UTC
        const summer = sunPosition(Date.UTC(2026, 5, 21, 11, 6), 52.52, 13.405);
        expect(summer.azimuth).to.be.closeTo(180, 1.5);
        expect(summer.elevation).to.be.closeTo(90 - 52.52 + 23.44, 0.1);
        const winter = sunPosition(Date.UTC(2026, 11, 21, 11, 6), 52.52, 13.405);
        expect(winter.elevation).to.be.closeTo(90 - 52.52 - 23.44, 0.1);
    });

    it('rises in the east at the equinox', () => {
        const sun = sunPosition(Date.UTC(2026, 2, 20, 6, 0), 0, 0);
        expect(sun.azimuth).to.be.closeTo(90, 0.5);
        expect(Math.abs(sun.elevation)).to.be.lessThan(3);
    });

    it('sunVector points south for a sun in the south, with north up in the plan', () => {
        const [x, y, z] = sunVector({ azimuth: 180, elevation: 30 }, 0);
        expect(x).to.be.closeTo(0, 1e-9);
        expect(y).to.be.closeTo(0.5, 1e-9);
        expect(z).to.be.closeTo(Math.cos(Math.PI / 6), 1e-9);
        // east is to the right
        expect(sunVector({ azimuth: 90, elevation: 0 }, 0)[0]).to.be.closeTo(1, 1e-9);
    });
});

describe('zones', () => {
    const scene = buildScene(readBuilding(projectFile([groundFloor()])));
    const south = (elevation: number): [number, number, number] => sunVector({ azimuth: 180, elevation }, 0);

    it('covers all six faces of a box with points', () => {
        const points = zonePoints({ ...ZONE, w: 1, d: 0.5, bottom: 0, top: 0.5 }, 0, 0.25);
        // 2 × (2 × 2) for the ends, 2 × (4 × 2) for the sides, 2 × (4 × 2) for top and bottom
        expect(points).to.have.length(8 + 16 + 16);
        expect(points.every(({ p }) => p[1] >= 0 && p[1] <= 0.5)).to.equal(true);
    });

    it('stands on the height of its floor', () => {
        const points = zonePoints(ZONE, 2.8, 0.25);
        expect(Math.min(...points.map(({ p }) => p[1]))).to.be.closeTo(2.8, 1e-9);
        expect(Math.max(...points.map(({ p }) => p[1]))).to.be.closeTo(3.55, 1e-9);
    });

    it('turns with its rotation', () => {
        const corners = zoneCorners({ x: 0, z: 0, w: 2, d: 1, rotation: 90 });
        expect(corners[0][0]).to.be.closeTo(0.5, 1e-9);
        expect(corners[0][1]).to.be.closeTo(-1, 1e-9);
    });

    it('a desk behind the window lies in the sun through it, at the right height of the sun only', () => {
        const points = zonePoints(ZONE, 0, 0.05);
        const low = zoneLight(scene, points, south(25), { doorsOpen: false });
        expect(low.lit).to.be.greaterThan(0);
        expect(Object.keys(low.byWindow)).to.deep.equal(['eg/w1']);
        expect(low.open).to.equal(0);
        expect(zoneWindows(ZONE, low)).to.deep.equal(['eg/w1']);
        const high = zoneLight(scene, points, south(70), { doorsOpen: false });
        expect(high.lit).to.equal(0);
        expect(zoneWindows(ZONE, high)).to.deep.equal([]);
    });

    it('nothing lies in the sun at night', () => {
        const light = zoneLight(scene, zonePoints(ZONE, 0, 0.1), sunVector({ azimuth: 180, elevation: -5 }, 0), {
            doorsOpen: false,
        });
        expect(light).to.deep.equal({ facing: 0, lit: 0, byWindow: {}, open: 0 });
    });

    it('a zone only asks for a window once enough of it lies in the sun', () => {
        const light = zoneLight(scene, zonePoints(ZONE, 0, 0.05), south(25), { doorsOpen: false });
        const share = (light.byWindow['eg/w1'] / light.facing) * 100;
        expect(zoneWindows({ ...ZONE, minShare: share - 1 }, light)).to.deep.equal(['eg/w1']);
        expect(zoneWindows({ ...ZONE, minShare: share + 1 }, light)).to.deep.equal([]);
    });

    it('a zone that counts for other windows does not ask for this one', () => {
        const light = zoneLight(scene, zonePoints(ZONE, 0, 0.05), south(25), { doorsOpen: false });
        expect(zoneWindows({ ...ZONE, windows: ['eg/other'] }, light)).to.deep.equal([]);
        expect(zoneWindows({ ...ZONE, windows: ['eg/other', 'eg/w1'] }, light)).to.deep.equal(['eg/w1']);
    });

    it('a zone outside lies in the sun through no window', () => {
        const light = zoneLight(scene, zonePoints({ ...ZONE, z: 8 }, 0, 0.1), south(40), { doorsOpen: false });
        expect(light.lit).to.be.greaterThan(0);
        expect(light.open).to.equal(light.lit);
        expect(zoneWindows(ZONE, light)).to.deep.equal([]);
    });

    it('a mirror brings the sun to a face that looks away from it', () => {
        const mirror = { id: 'm1', type: 'mirror_80', x: 2, z: 0.02, rotation: 0, w: 1, d: 0.04, h: 1.5, mount_y: 0.5 };
        const withMirror = buildScene(readBuilding(projectFile([groundFloor({ furniture: [mirror] })])));
        // a screen in the middle of the room whose front looks north, towards the mirror
        const screen: Zone = { ...ZONE, z: 2, w: 0.8, d: 0, bottom: 0.4, top: 0.9 };
        const points = zonePoints(screen, 0, 0.05).filter(({ n }) => n[2] < 0);
        const sun = south(10);
        const without = pointsLight(withMirror, points, sun, { doorsOpen: false });
        expect(without.some(p => p.lit)).to.equal(false);
        const reflected = pointsLight(withMirror, points, sun, { doorsOpen: false, mirrors: withMirror.mirrors });
        const lit = reflected.filter(p => p.lit);
        expect(lit.length).to.be.greaterThan(0);
        expect(lit.every(p => p.mirror === 'eg/m1' && p.through.includes('eg/w1'))).to.equal(true);
        const light = zoneLight(withMirror, points, sun, { doorsOpen: false, mirrors: withMirror.mirrors });
        expect(zoneWindows(screen, light)).to.deep.equal(['eg/w1']);
    });
});

describe('plan-read', () => {
    it('lists the plans of a file and reads the first one if none is named', () => {
        const file = projectFile([groundFloor()]);
        expect(planChoices(file)).to.deep.equal([{ id: 'main', name: 'Test' }]);
        expect(readBuilding(file).floors[0].rooms[0].id).to.equal('a');
        expect(readBuilding(file, 'gone').floors).to.have.length(1);
    });

    it('refuses what is no plan', () => {
        expect(() => readBuilding({})).to.throw(PlanError);
        expect(() => readBuilding(null)).to.throw(PlanError);
        expect(() => readBuilding(projectFile([{ id: 'eg', rooms: [{ id: 'a', points: [[0, 'x']] }] }]))).to.throw(
            PlanError,
        );
    });

    it('leaves out furniture it cannot read instead of failing', () => {
        const file = projectFile([groundFloor({ furniture: [{ id: 'broken' }, null] })]);
        expect(readBuilding(file).floors[0].furniture).to.deep.equal([]);
    });

    it('finds the states behind the blinds of home3d', () => {
        const covers = readCovers({
            mappings: [
                {
                    entity_id: 'cover.abc',
                    name: 'Blind',
                    state: 'alias.0.blind.ACTUAL',
                    attributes: { current_position: { id: 'alias.0.blind.ACTUAL' } },
                    actions: { set_cover_position: [{ id: 'alias.0.blind.SET', field: 'position' }] },
                },
                { entity_id: 'light.x', state: 'a.b' },
            ],
        });
        expect(covers).to.deep.equal([
            { entity: 'cover.abc', name: 'Blind', set: 'alias.0.blind.SET', actual: 'alias.0.blind.ACTUAL' },
        ]);
    });
});

describe('settings', () => {
    it('numbers new zones the same in every language and keeps the stored ids', () => {
        const box = { w: 1, d: 1, top: 1 };
        const ids = (...zones: object[]): string[] =>
            readSettings({ zones: zones.map(z => ({ ...box, ...z })) }).zones.map(z => z.id);
        expect(ids({ name: 'Зона 1' }, { name: '区域 2' }, { name: 'Küche' })).to.deep.equal([
            'zone_1',
            'zone_2',
            'zone_3',
        ]);
        expect(ids({ id: 'K_che' }, { id: 'Zone_3' }, { name: 'Zone 3' })).to.deep.equal(['K_che', 'Zone_3', 'zone_4']);
        // no two that differ only in capital letters
        expect(ids({ id: 'Sofa' }, { id: 'sofa' })).to.deep.equal(['Sofa', 'sofa_2']);
    });

    it('follows the sun as often as set and looks at the sensors every minute at the latest', () => {
        expect(rhythm(10)).to.deep.equal({ step: 10, sunEvery: 1 });
        expect(rhythm(60)).to.deep.equal({ step: 60, sunEvery: 1 });
        expect(rhythm(90)).to.deep.equal({ step: 45, sunEvery: 2 });
        expect(rhythm(300)).to.deep.equal({ step: 60, sunEvery: 5 });
        for (let interval = 10; interval <= 3600; interval++) {
            const { step, sunEvery } = rhythm(interval);
            expect(step).to.be.at.most(60);
            expect(step * sunEvery).to.be.closeTo(interval, 1e-9);
        }
    });

    it('gives defaults for an instance that was never configured', () => {
        const s = readSettings({});
        expect(s.zones).to.deep.equal([]);
        expect(s.shadePosition).to.equal(20);
        expect(s.atticCeiling).to.equal(true);
        expect(s.doorsOpen).to.equal(true);
        expect(s.sensors).to.deep.equal([]);
        expect(readSettings(undefined)).to.deep.equal(s);
    });

    it('keeps the ids of zones unique and usable in object ids', () => {
        const s = readSettings({
            zones: [
                { id: 'Sofa_links', w: 1, d: 1, top: 1 },
                { id: 'Sofa links', w: 1, d: 1, top: 1 },
                { id: 'ä.ö', w: 1, d: 1, top: 1 },
            ],
        });
        expect(s.zones.map(z => z.id)).to.deep.equal(['Sofa_links', 'Sofa_links_2', '_']);
        expect(safeId('eg/w1')).to.equal('eg_w1');
    });

    it('drops a zone without a size, keeps a flat one', () => {
        const used = new Set<string>();
        expect(readZone({ w: 1, d: 0, top: 0 }, used)).to.equal(null);
        expect(readZone({ w: 1, d: 1, top: 0 }, used)).to.not.equal(null);
        expect(readZone('zone', used)).to.equal(null);
    });

    it('reads the blinds of windows, sensors and mirrors', () => {
        const s = readSettings({
            windows: { 'eg/w1': { setId: ' a.0.set ', shade: '' }, 'eg/w2': { setId: 'b', shade: 35, enabled: false } },
            sensors: [{ id: 'lux.0.value', on: '30000', off: 15000 }, { id: '' }],
            mirrors: ['eg/m1', 5],
        });
        expect(s.windows['eg/w1']).to.deep.equal({ setId: 'a.0.set', actualId: '', shade: null, enabled: true });
        expect(s.windows['eg/w2'].shade).to.equal(35);
        expect(s.sensors).to.deep.equal([
            { id: 'lux.0.value', name: '', on: 30000, off: 15000, windows: [], enabled: true },
        ]);
        expect(s.mirrors).to.deep.equal(['eg/m1']);
    });
});

describe('mirrors of the user', () => {
    const base = {
        id: 'm',
        name: 'Mirror',
        floor: 'eg',
        x: 2,
        z: 0.05,
        w: 1,
        h: 1.5,
        bottom: 0.5,
        tilt: 0,
        enabled: true,
    };

    it('an upright mirror looks along its turn and stands on its lower edge', () => {
        const m = ownMirror({ ...base, rotation: 0 }, 2.8);
        expect(m.key).to.equal('own/m');
        expect(m.n[2]).to.be.closeTo(1, 1e-9);
        expect(m.o[1]).to.be.closeTo(2.8 + 0.5 + 0.75, 1e-9);
        const turned = ownMirror({ ...base, rotation: 90 }, 0);
        expect(turned.n[0]).to.be.closeTo(-1, 1e-9);
        expect(turned.n[2]).to.be.closeTo(0, 1e-9);
    });

    it('a mirror leaning back looks upwards, its axes stay at right angles', () => {
        const m = ownMirror({ ...base, rotation: 30, tilt: 20 }, 0);
        const dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        expect(m.n[1]).to.be.closeTo(Math.sin((20 * Math.PI) / 180), 1e-9);
        expect(dot(m.n, m.eu)).to.be.closeTo(0, 1e-9);
        expect(dot(m.n, m.ev)).to.be.closeTo(0, 1e-9);
        expect(dot(m.eu, m.ev)).to.be.closeTo(0, 1e-9);
        expect(dot(m.n, m.n)).to.be.closeTo(1, 1e-9);
    });

    it('throws the sun on like a mirror of home3d', () => {
        const scene = buildScene(readBuilding(projectFile([groundFloor()])));
        const settings = readSettings({
            ownMirrors: [
                { ...base, rotation: 0 },
                { ...base, id: 'off', enabled: false },
            ],
        });
        const mirrors = trackedMirrors(scene, settings);
        expect(mirrors.map(m => m.key)).to.deep.equal(['own/m']);
        const screen: Zone = { ...ZONE, z: 2, w: 0.8, d: 0, bottom: 0.4, top: 0.9 };
        const points = zonePoints(screen, 0, 0.05).filter(({ n }) => n[2] < 0);
        const sun = sunVector({ azimuth: 180, elevation: 10 }, 0);
        const lit = pointsLight(scene, points, sun, { doorsOpen: false, mirrors }).filter(p => p.lit);
        expect(lit.length).to.be.greaterThan(0);
        expect(lit.every(p => p.mirror === 'own/m')).to.equal(true);
    });

    it('a mirror on a floor that is not in the plan is left out, one without a size is not stored', () => {
        const scene = buildScene(readBuilding(projectFile([groundFloor()])));
        expect(trackedMirrors(scene, readSettings({ ownMirrors: [{ ...base, floor: 'attic' }] }))).to.deep.equal([]);
        expect(readSettings({ ownMirrors: [{ ...base, w: 0 }] }).ownMirrors).to.deep.equal([]);
    });
});

describe('a plan of the user, without home3d', () => {
    // four walls around 4 m × 4 m, a window in the south wall, a ceiling over it all
    const plan = readOwnPlan({
        north: 0,
        height: 2.5,
        walls: [
            { id: 'n', a: [0, 0], b: [4, 0], thickness: 0.3 },
            { id: 'e', a: [4, 0], b: [4, 4], thickness: 0.3 },
            { id: 's', a: [4, 4], b: [0, 4], thickness: 0.3 },
            { id: 'w', a: [0, 4], b: [0, 0], thickness: 0.3 },
            { id: 'nothing', a: [1, 1], b: [1, 1] },
        ],
        windows: [
            { id: 'w1', name: 'South', wall: 's', offset: 2, width: 1, sill: 1, height: 1 },
            { id: 'lost', wall: 'gone', offset: 1, width: 1, sill: 1, height: 1 },
        ],
        slabs: [
            {
                id: 'ceiling',
                points: [
                    [-0.5, -0.5],
                    [4.5, -0.5],
                    [4.5, 4.5],
                    [-0.5, 4.5],
                ],
                bottom: 2.5,
                top: 2.7,
            },
        ],
    });
    const scene = buildOwnScene(plan);
    const desk: Zone = { ...ZONE, floor: OWN_FLOOR };

    it('leaves out what has no size or sits in no wall', () => {
        expect(plan.walls.map(w => w.id)).to.deep.equal(['n', 'e', 's', 'w']);
        expect(plan.windows.map(w => w.id)).to.deep.equal(['w1']);
        expect(scene.windows.map(w => w.key)).to.deep.equal(['own/w1']);
        expect(scene.floors.map(f => f.id)).to.deep.equal([OWN_FLOOR]);
        expect(scene.warnings).to.deep.equal([]);
    });

    it('the sun reaches the desk through the window, and only through it', () => {
        const points = zonePoints(desk, 0, 0.05);
        const low = zoneLight(scene, points, sunVector({ azimuth: 180, elevation: 25 }, 0), { doorsOpen: true });
        expect(zoneWindows(desk, low)).to.deep.equal(['own/w1']);
        expect(low.open).to.equal(0);
        for (const azimuth of [0, 90, 270]) {
            const light = zoneLight(scene, points, sunVector({ azimuth, elevation: 25 }, 0), { doorsOpen: true });
            expect(light.lit, `azimuth ${azimuth}`).to.equal(0);
        }
    });

    it('the slab keeps the sun out from above, without it the sun falls in', () => {
        const points = zonePoints(desk, 0, 0.1);
        const high = sunVector({ azimuth: 180, elevation: 80 }, 0);
        expect(zoneLight(scene, points, high, { doorsOpen: true }).lit).to.equal(0);
        const open = buildOwnScene({ ...plan, slabs: [] });
        expect(zoneLight(open, points, high, { doorsOpen: true }).open).to.be.greaterThan(0);
    });

    it('a wall of its own height is that high, the others as high as the plan says', () => {
        const low = buildOwnScene(readOwnPlan({ height: 2.5, walls: [{ id: 'a', a: [0, 0], b: [4, 0], height: 1 }] }));
        expect(low.prisms.filter(p => p.kind === 'wall').map(p => p.y1)).to.deep.equal([1]);
        expect(scene.prisms.filter(p => p.kind === 'wall').every(p => Math.abs(p.y1 - 2.5) < 1e-9)).to.equal(true);
    });
});
