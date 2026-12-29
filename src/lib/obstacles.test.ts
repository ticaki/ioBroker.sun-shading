import { expect } from 'chai';
import { withObstacles, type Obstacle } from './obstacles';
import { readBuilding } from './plan-read';
import { buildScene } from './scene';
import { readObstacle, readSettings } from './settings';
import { sunVector } from './sun';
import { groundFloor, projectFile } from './test-house.test';
import { landing, trace } from './trace';
import { zoneLight, zonePoints, type Zone } from './zones';

/** A cupboard in front of the south window of the test house: 1.6 m wide, 0.4 m deep, 2 m high. */
const CUPBOARD: Obstacle = {
    id: 'cupboard',
    name: 'Cupboard',
    floor: 'eg',
    x: 2,
    z: 3.4,
    w: 1.6,
    d: 0.4,
    rotation: 0,
    bottom: 0,
    top: 2,
    enabled: true,
};

const house = buildScene(readBuilding(projectFile([groundFloor()])));
// the sun in the south, 30 degrees high
const sun = sunVector({ azimuth: 180, elevation: 30 }, house.north);
const how = { doorsOpen: false };

describe('obstacles', () => {
    it('an obstacle stops the sun that came through the window', () => {
        expect(trace(house, [2, 0.5, 2.5], sun, how).blocked).to.equal(false);
        const hit = trace(withObstacles(house, [CUPBOARD]), [2, 0.5, 2.5], sun, how);
        expect(hit.blocked).to.equal(true);
        expect(hit.by).to.deep.equal({ kind: 'obstacle', id: 'cupboard' });
    });

    it('lets the sun pass beside it and above it', () => {
        const scene = withObstacles(house, [{ ...CUPBOARD, w: 0.4, x: 1.7 }]);
        expect(trace(scene, [2.3, 0.5, 2.5], sun, how).blocked).to.equal(false);
        const low = withObstacles(house, [{ ...CUPBOARD, top: 0.6 }]);
        expect(trace(low, [2, 0.5, 2.5], sun, how).blocked).to.equal(false);
    });

    it('is turned like a zone', () => {
        // a board that runs from north to south lets the ray beside it pass; turned across the room it does not
        const board = { ...CUPBOARD, w: 0.1, d: 1.6, x: 2, z: 3 };
        expect(trace(withObstacles(house, [board]), [2.3, 0.5, 2.5], sun, how).blocked).to.equal(false);
        const across = withObstacles(house, [{ ...board, rotation: 90 }]);
        expect(trace(across, [2.3, 0.5, 2.5], sun, how).blocked).to.equal(true);
    });

    it('stands on its floor: heights count from there', () => {
        const upper = groundFloor({ id: 'og', name: 'Upper floor', elevation: 2.7 });
        const two = buildScene(readBuilding(projectFile([groundFloor(), upper])));
        const scene = withObstacles(two, [{ ...CUPBOARD, floor: 'og' }]);
        expect(trace(scene, [2, 3.2, 2.5], sun, how).by).to.deep.equal({ kind: 'obstacle', id: 'cupboard' });
        expect(trace(scene, [2, 0.5, 2.5], sun, how).blocked).to.equal(false);
    });

    it('leaves out what is switched off or stands on a floor the plan does not have', () => {
        expect(withObstacles(house, [{ ...CUPBOARD, enabled: false }])).to.equal(house);
        expect(withObstacles(house, [{ ...CUPBOARD, floor: 'attic' }])).to.equal(house);
        expect(withObstacles(house, [CUPBOARD])).to.not.equal(house);
        expect(house.prisms.some(p => p.kind === 'obstacle')).to.equal(false);
    });

    it('does not shade a zone that lies on it, but one behind it', () => {
        const zone: Zone = { ...CUPBOARD, id: 'z', name: 'z', bottom: 0, top: 0.5, windows: [], minShare: 0 };
        const table = { ...CUPBOARD, z: 2.5, w: 1, d: 1, top: 0.5 };
        const scene = withObstacles(house, [table]);
        // a zone of the very size of the table: the sun lies on its top as without the table
        const same = zonePoints({ ...zone, z: 2.5, w: 1, d: 1 }, 0, 0.1);
        expect(zoneLight(scene, same, sun, how).lit).to.equal(zoneLight(house, same, sun, how).lit);
        expect(zoneLight(scene, same, sun, how).lit).to.be.greaterThan(0);
        // a patch of floor north of the table lies in its shadow
        const behind = zonePoints({ ...zone, z: 1.9, w: 1, d: 0.2, top: 0 }, 0, 0.1);
        expect(zoneLight(house, behind, sun, how).lit).to.be.greaterThan(0);
        expect(zoneLight(scene, behind, sun, how).lit).to.equal(0);
    });

    it('the light of a window lands on it', () => {
        const scene = withObstacles(house, [CUPBOARD]);
        const inwards: [number, number, number] = [-sun[0], -sun[1], -sun[2]];
        // from the middle of the window into the room
        const from: [number, number, number] = [2, 1.5, 4];
        expect(landing(scene, from, inwards, how)).to.be.lessThan(landing(house, from, inwards, how));
    });
});

describe('readObstacle', () => {
    it('takes a box and puts bottom and top in order', () => {
        const o = readObstacle(
            { name: 'Shelf 1', floor: 'eg', x: 1, z: 2, w: 1, d: 0.3, bottom: 2, top: 0 },
            new Set(),
        );
        expect(o).to.deep.include({ id: 'obstacle_1', name: 'Shelf 1', bottom: 0, top: 2, rotation: 0, enabled: true });
    });

    it('takes nothing that is flat in a direction', () => {
        expect(readObstacle({ w: 0, d: 1, bottom: 0, top: 1 }, new Set())).to.equal(null);
        expect(readObstacle({ w: 1, d: 0.001, bottom: 0, top: 1 }, new Set())).to.equal(null);
        expect(readObstacle({ w: 1, d: 1, bottom: 1, top: 1 }, new Set())).to.equal(null);
        expect(readObstacle('box', new Set())).to.equal(null);
    });

    it('gives every obstacle an id of its own', () => {
        const box = { name: 'Box', w: 1, d: 1, bottom: 0, top: 1 };
        const settings = readSettings({ obstacles: [box, box, { w: 0 }] });
        expect(settings.obstacles.map(o => o.id)).to.deep.equal(['obstacle_1', 'obstacle_2']);
        expect(readSettings({}).obstacles).to.deep.equal([]);
    });
});
