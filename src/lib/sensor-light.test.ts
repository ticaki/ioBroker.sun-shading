import { expect } from 'chai';
import { readBuilding } from './plan-read';
import { buildScene } from './scene';
import { newSensorPlace, sensorSays, sensorSun, sunShines, type SensorPlace, type SensorSun } from './sensor-light';
import { readSettings } from './settings';
import { sunPosition } from './sun';
import { groundFloor, projectFile } from './test-house.test';

const scene = buildScene(readBuilding(projectFile([groundFloor()], {})));
const where = { latitude: 50, longitude: 10 };
const floor = scene.floors[0].id;
/** two metres in front of the south wall */
const south: SensorPlace = { floor, x: 2, z: 6, height: 2, tilt: 0, direction: 180 };
const at = (place: SensorPlace, time: string): SensorSun | undefined =>
    sensorSun(scene, place, Date.parse(time), where, { doorsOpen: true });

describe('a light sensor outdoors', () => {
    it('in the sun its value counts for a surface that faces the sun', () => {
        const time = '2026-06-21T14:00:00Z';
        const { elevation } = sunPosition(Date.parse(time), where.latitude, where.longitude);
        const seen = at(south, time);
        expect(seen?.sees).to.equal('sun');
        expect(seen?.sees === 'sun' && seen.factor).to.be.closeTo(1 / Math.sin((elevation * Math.PI) / 180), 1e-9);
    });
    it('one that looks at the sun keeps its value', () => {
        const time = '2026-03-20T11:27:00Z';
        const { elevation, azimuth } = sunPosition(Date.parse(time), where.latitude, where.longitude);
        const seen = at({ ...south, tilt: 90 - elevation, direction: azimuth }, time);
        expect(seen?.sees === 'sun' && seen.factor).to.be.closeTo(1, 1e-9);
    });
    it('behind the house it stands in the shade', () => {
        expect(at({ ...south, z: -0.8, height: 0.5 }, '2026-12-21T11:20:00Z')?.sees).to.equal('shade');
    });
    it('a sun that grazes it, stands behind it or is down says nothing', () => {
        expect(at(south, '2026-06-21T18:40:00Z')?.sees).to.equal('grazing');
        expect(at({ ...south, tilt: 90, direction: 0 }, '2026-06-21T11:20:00Z')?.sees).to.equal('grazing');
        expect(at(south, '2026-06-21T23:00:00Z')?.sees).to.equal('night');
    });
    it('it is night only when the sun is no longer seen, a little below the horizon', () => {
        const night = (elevation: number): boolean => {
            let time = Date.parse('2026-06-21T12:00:00Z');
            while (sunPosition(time, where.latitude, where.longitude).elevation > elevation) {
                time += 10_000;
            }
            return at(south, new Date(time).toISOString())?.sees === 'night';
        };
        expect(night(-0.5)).to.equal(false);
        expect(night(-0.65)).to.equal(true);
    });
    it('bright always counts, dark only while it would see the sun', () => {
        const limits = { on: 50000, off: 30000 };
        for (const sees of ['sun', 'shade', 'grazing'] as const) {
            expect(sensorSays(limits, 26000, { sees, factor: 2 })).to.equal(true);
            expect(sensorSays(limits, 20000, { sees, factor: 2 })).to.equal(undefined);
            expect(sensorSays(limits, 1000, { sees, factor: 2 })).to.equal(sees === 'sun' ? false : undefined);
        }
        expect(sensorSays(limits, 90000, { sees: 'night' })).to.equal(undefined);
        expect(sensorSays(limits, 1000, undefined)).to.equal(false);
    });
    it('one behind a blind never says that the sun does not shine', () => {
        const limits = { on: 10000, off: 5000 };
        expect(sensorSays(limits, 30000, undefined, true)).to.equal(true);
        expect(sensorSays(limits, 0, undefined, true)).to.equal(undefined);
    });
    it('what was said last counts, and of two at the same time the one that sees the sun', () => {
        expect(sunShines([{ yes: 0, no: 0 }])).to.equal(false);
        expect(sunShines([{ yes: 5, no: 3 }])).to.equal(true);
        expect(
            sunShines([
                { yes: 5, no: 7 },
                { yes: 6, no: 0 },
            ]),
        ).to.equal(false);
        expect(
            sunShines([
                { yes: 5, no: 7 },
                { yes: 8, no: 0 },
            ]),
        ).to.equal(true);
        expect(
            sunShines([
                { yes: 0, no: 7 },
                { yes: 7, no: 0 },
            ]),
        ).to.equal(true);
    });
    it('a sensor that sees nothing is not blown up without end', () => {
        const low = at(south, '2026-06-21T18:55:00Z');
        expect(low?.sees === 'grazing' && low.factor).to.be.closeTo(1 / Math.sin(Math.PI / 18), 1e-9);
        const behind = at({ ...south, tilt: 90, direction: 0 }, '2026-06-21T11:20:00Z');
        expect(behind?.sees === 'grazing' && behind.factor).to.be.lessThan(1.2);
    });
    it('a sensor behind a blind is read from the settings, but not together with a place', () => {
        const [a, b] = readSettings({
            sensors: [
                { id: 'a', covered: true },
                { id: 'b', covered: true, place: south },
            ],
        }).sensors;
        expect(a.covered).to.equal(true);
        expect(b).to.not.have.property('covered');
    });
    it('a floor that is not in the plan is reported', () => {
        expect(at({ ...south, floor: 'gone' }, '2026-06-21T11:20:00Z')).to.equal(undefined);
    });
    it('a new one is put in front of the south side, into the sun', () => {
        const place = newSensorPlace(scene);
        expect(place.x).to.be.closeTo(2, 0.3);
        expect(place.z).to.be.greaterThan(5.5);
        expect(at(place, '2026-12-21T11:20:00Z')?.sees).to.equal('sun');
    });
    it('the place is read from the settings, one that is broken is left out', () => {
        const read = (place: unknown): unknown =>
            readSettings({ sensors: [{ id: 'a.b', on: 5, place }] }).sensors[0].place;
        expect(read(south)).to.deep.equal(south);
        expect(read({ floor: 'f', x: 1, z: '2', tilt: 200, direction: -90 })).to.deep.equal({
            floor: 'f',
            x: 1,
            z: 2,
            height: 0,
            tilt: 90,
            direction: 270,
        });
        expect(read({ floor: 'f', x: 'a', z: 1 })).to.equal(undefined);
        expect(read(undefined)).to.equal(undefined);
    });
});
