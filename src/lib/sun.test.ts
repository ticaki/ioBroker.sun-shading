import { expect } from 'chai';
import { readBuilding } from './plan-read';
import { buildScene } from './scene';
import { lightVector, sunIsHighEnough, sunIsUp, sunVector } from './sun';
import { groundFloor, projectFile } from './test-house.test';
import { zoneLight, zonePoints, type Zone } from './zones';

const south = (elevation: number): { azimuth: number; elevation: number } => ({ azimuth: 180, elevation });

describe('the sun at the horizon', () => {
    it('is seen until it is 0.6 degrees below it', () => {
        expect(sunIsUp(south(0))).to.equal(true);
        expect(sunIsUp(south(-0.59))).to.equal(true);
        expect(sunIsUp(south(-0.6))).to.equal(false);
    });
    it('a limit of 0 means as long as it is seen, any other counts as it is', () => {
        expect(sunIsHighEnough(south(-0.5), 0)).to.equal(true);
        expect(sunIsHighEnough(south(-0.7), 0)).to.equal(false);
        expect(sunIsHighEnough(south(0.4), 0.5)).to.equal(false);
        expect(sunIsHighEnough(south(0.5), 0.5)).to.equal(true);
        expect(sunIsHighEnough(south(2.9), 3)).to.equal(false);
        expect(sunIsHighEnough(south(3), 3)).to.equal(true);
    });
    it('sends its light in level and never from below while it is seen', () => {
        expect(lightVector(south(-0.5), 0)[1]).to.be.within(1e-6, 1e-3);
        expect(lightVector(south(-0.7), 0)[1]).to.be.below(0);
        expect(lightVector(south(20), 30)).to.deep.equal(sunVector(south(20), 30));
    });
    it('still shines through a window', () => {
        const scene = buildScene(readBuilding(projectFile([groundFloor()], {})));
        const zone: Zone = {
            id: 'wall',
            name: 'Wall',
            floor: scene.floors[0].id,
            x: 2,
            z: 2,
            w: 3,
            d: 1,
            rotation: 0,
            bottom: 0,
            top: 2.2,
            windows: [],
            minShare: 0,
            enabled: true,
        };
        const points = zonePoints(zone, scene.floors[0].elevation, 0.1);
        const lit = (elevation: number): number =>
            zoneLight(scene, points, lightVector(south(elevation), scene.north), { doorsOpen: true }).lit;
        expect(lit(-0.5)).to.be.greaterThan(0);
        expect(lit(-0.7)).to.equal(0);
    });
});
