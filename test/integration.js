/**
 * The adapter in a real js-controller: it reads a made-up plan of home3d, follows the sun and moves a blind.
 * No connection to anything real.
 *
 * Run: npm run build && npm run test:integration
 */
const path = require('path');
const { expect } = require('chai');
const { tests } = require('@iobroker/testing');

const NS = 'sun-shading.0';
const BLIND = 'test.0.blind';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Plan in the format of home3d: one room with a window to the south, north is up */
const PLAN = {
    version: 2,
    plans: {
        main: {
            id: 'main',
            name: 'Test',
            building: {
                version: 1,
                settings: { wall_exterior: 0.3, wall_interior: 0.1, north: 0, roof: { type: 'none' } },
                floors: [
                    {
                        id: 'eg',
                        name: 'EG',
                        elevation: 0,
                        height: 2.5,
                        rooms: [{ id: 'a', name: 'Room', points: [[0, 0], [4, 0], [4, 4], [0, 4]] }],
                        openings: [
                            { id: 'w1', room_id: 'a', edge: 2, offset: 2, width: 1, type: 'window', sill: 1, height: 1 },
                        ],
                        furniture: [],
                        outdoor: [],
                    },
                ],
            },
        },
    },
};

/** A desk behind the window: it lies in the sun while the sun stands in the south about 30° high */
const DESK = { id: 'desk', name: 'Desk', floor: 'eg', x: 2, z: 3, w: 1, d: 0.6, rotation: 0, bottom: 0, top: 0.75 };

/** A place on earth where the sun stands in the south, 30° high, right now */
function placeWithSunInTheSouth() {
    const { sunPosition } = require('../build/lib/sun');
    const now = Date.now();
    let best = { score: Infinity, latitude: 0, longitude: 0 };
    for (let latitude = -60; latitude <= 80; latitude += 0.5) {
        for (let longitude = -180; longitude < 180; longitude += 0.5) {
            const sun = sunPosition(now, latitude, longitude);
            const score = Math.abs(sun.azimuth - 180) + Math.abs(sun.elevation - 30);
            if (score < best.score) {
                best = { score, latitude, longitude };
            }
        }
    }
    return best;
}

const value = async (harness, id) => (await harness.states.getStateAsync(id))?.val;

async function until(what, check, timeout = 20000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
        if (await check()) {
            return;
        }
        await sleep(250);
    }
    throw new Error(`timeout: ${what}`);
}

/** The house under a sun in the south, a blind that is open, and the adapter started with these settings */
async function start(harness, native) {
    const db = harness.objects;
    const place = placeWithSunInTheSouth();
    expect(place.score).to.be.lessThan(2);
    const system = await db.getObjectAsync('system.config');
    system.common.latitude = place.latitude;
    system.common.longitude = place.longitude;
    await db.setObjectAsync('system.config', system);

    await db.setObjectAsync('system.adapter.home3d.0', { type: 'instance', common: { name: 'home3d' }, native: {} });
    await db.setObjectAsync('home3d.0', { type: 'meta', common: { name: '', type: 'meta.user' }, native: {} });
    await db.writeFileAsync('home3d.0', 'default/data.json', JSON.stringify(PLAN));
    await db.setObjectAsync(BLIND, {
        type: 'state',
        common: { name: 'Blind', type: 'number', role: 'level.blind', read: true, write: true },
        native: {},
    });
    await harness.states.setStateAsync(BLIND, { val: 100, ack: true });

    await harness.changeAdapterConfig('sun-shading', {
        native: {
            source: { kind: 'home3d', instance: 'home3d.0', project: 'default', plan: 'main' },
            zones: [DESK],
            windows: {},
            shadePosition: 20,
            openPosition: 100,
            delayOn: 0,
            delayOff: 0,
            minElevation: 0,
            interval: 10,
            ...native,
        },
    });
    await harness.startAdapterAndWait();
}

tests.integration(path.join(__dirname, '..'), {
    defineAdditionalTests({ suite }) {
        suite('a zone in the sun, a window with a blind', getHarness => {
            it('moves the blind into sun protection and back', async function () {
                this.timeout(90000);
                const harness = getHarness();
                await start(harness, { windows: { 'eg/w1': { setId: BLIND, actualId: '', shade: null, enabled: true } } });

                await until('the blind goes into sun protection', async () => (await value(harness, BLIND)) === 20);
                // the states of the window follow the blind within the same look
                await until(
                    'the window shows its position',
                    async () => (await value(harness, `${NS}.windows.eg_w1.position`)) === 20,
                );
                expect(await value(harness, `${NS}.info.connection`)).to.equal(true);
                expect(await value(harness, `${NS}.info.timezone`)).to.equal(
                    new Intl.DateTimeFormat().resolvedOptions().timeZone,
                );
                expect(await value(harness, `${NS}.zones.desk.sunlit`)).to.equal(true);
                expect(JSON.parse(await value(harness, `${NS}.zones.desk.windows`))).to.deep.equal(['eg/w1']);
                expect(await value(harness, `${NS}.zones.desk.share`)).to.be.greaterThan(0);
                expect(await value(harness, `${NS}.windows.eg_w1.sunlit`)).to.equal(true);
                expect(await value(harness, `${NS}.windows.eg_w1.shading`)).to.equal(true);
                expect(await value(harness, `${NS}.windows.eg_w1.position`)).to.equal(20);
                expect(await value(harness, `${NS}.sun.elevation`)).to.be.closeTo(30, 3);

                // switched off: the blind goes back to where it stood
                await harness.states.setStateAsync(`${NS}.enabled`, { val: false, ack: false });
                await until('the blind goes back', async () => (await value(harness, BLIND)) === 100);
                await until(
                    'the window shows its position',
                    async () => (await value(harness, `${NS}.windows.eg_w1.position`)) === 100,
                );
                expect(await value(harness, `${NS}.windows.eg_w1.shading`)).to.equal(false);
                expect(await value(harness, `${NS}.windows.eg_w1.position`)).to.equal(100);
            });
        });

        suite('a sensor between two calculations of the sun', getHarness => {
            it('ends the sun protection before the sun is followed again', async function () {
                this.timeout(90000);
                const harness = getHarness();
                const sensor = '0_userdata.0.lux';
                await harness.objects.setObjectAsync(sensor, {
                    type: 'state',
                    common: { name: 'Lux', type: 'number', role: 'value.brightness', read: true, write: true },
                    native: {},
                });
                await harness.states.setStateAsync(sensor, { val: 50000, ack: true });
                // the sensors are looked at after 30.5 s, the sun is followed after 61 s
                await start(harness, {
                    interval: 61,
                    sensors: [{ id: sensor, name: 'Lux', on: 30000, off: 20000, windows: [], enabled: true }],
                });
                const started = Date.now();
                const position = `${NS}.windows.eg_w1.position`;
                await until('the window counts as shaded', async () => (await value(harness, position)) === 20);
                await harness.states.setStateAsync(sensor, { val: 100, ack: true });
                await until('the window counts as open again', async () => (await value(harness, position)) === 100, 45000);
                expect(Date.now() - started).to.be.lessThan(55000);
                expect(await value(harness, `${NS}.windows.eg_w1.demand`)).to.equal(0);
                expect(await value(harness, `${NS}.windows.eg_w1.share`)).to.be.greaterThan(0);
            });
        });

        suite('a light sensor with a place in the plan', getHarness => {
            it('counts for a surface that faces the sun', async function () {
                this.timeout(90000);
                const harness = getHarness();
                const [sensor, inside] = ['0_userdata.0.flat', '0_userdata.0.inside'];
                for (const id of [sensor, inside]) {
                    await harness.objects.setObjectAsync(id, {
                        type: 'state',
                        common: { name: 'Lux', type: 'number', role: 'value.brightness', read: true, write: true },
                        native: {},
                    });
                    await harness.states.setStateAsync(id, { val: 0, ack: true });
                }
                await harness.states.setStateAsync(sensor, { val: 20000, ack: true });
                // the sun stands 30° high: a sensor that lies flat gets half of what a surface facing the sun gets
                const place = { floor: 'eg', x: 2, z: 7, height: 2, tilt: 0, direction: 180 };
                await start(harness, {
                    sensors: [
                        { id: sensor, name: 'Lux', on: 35000, off: 30000, windows: [], enabled: true, place },
                        { id: inside, name: 'In', on: 10000, off: 5000, windows: [], enabled: true, covered: true },
                    ],
                });
                const demand = async () => value(harness, `${NS}.windows.eg_w1.demand`);
                await until('the sensor agrees', async () => (await demand()) === 100);
                expect(JSON.parse(await value(harness, `${NS}.info.sensors`))).to.deep.equal({
                    [sensor]: true,
                    [inside]: true,
                });
                await harness.states.setStateAsync(sensor, { val: 10000, ack: true });
                await until('the sensor does not agree any more', async () => (await demand()) === 0);
                // one behind a blind: bright it is enough, dark it says nothing
                await harness.states.setStateAsync(inside, { val: 30000, ack: true });
                await until('the sensor behind the blind sees the sun', async () => (await demand()) === 100);
                await harness.states.setStateAsync(inside, { val: 0, ack: true });
                await until('the other one sees clouds', async () => (await demand()) === 0);
                await harness.states.setStateAsync(sensor, { val: 20000, ack: true });
                await until('the sun is back', async () => (await demand()) === 100);
            });
        });

        suite('states of others and states that are gone', getHarness => {
            it('counts confirmed values and those of the user, keeps states with custom settings', async function () {
                this.timeout(90000);
                const harness = getHarness();
                const db = harness.objects;
                const lux = { type: 'state', common: { name: 'Lux', type: 'number', role: 'value.brightness' }, native: {} };
                const sensor = id => ({ id, name: 'Lux', on: 30000, off: 20000, windows: [], enabled: true });
                await db.setObjectAsync('test.0.lux', lux);
                await db.setObjectAsync('0_userdata.0.lux', lux);
                await harness.states.setStateAsync('test.0.lux', { val: 100, ack: false });
                await harness.states.setStateAsync('0_userdata.0.lux', { val: 50000, ack: false });

                const old = `${NS}.zones.old`;
                await db.setObjectAsync(old, { type: 'channel', common: { name: 'Old' }, native: {} });
                const custom = { 'history.0': { enabled: true } };
                await db.setObjectAsync(`${old}.sunlit`, {
                    type: 'state',
                    common: { name: 'x', type: 'boolean', role: 'indicator', read: true, write: false, custom },
                    native: {},
                });
                await harness.states.setStateAsync(`${old}.sunlit`, { val: true, ack: true });
                await db.setObjectAsync(`${old}.share`, {
                    type: 'state',
                    common: { name: 'x', type: 'number', role: 'value', read: true, write: false },
                    native: {},
                });

                await start(harness, { sensors: [sensor('test.0.lux'), sensor('0_userdata.0.lux')] });
                const position = `${NS}.windows.eg_w1.position`;
                // the unconfirmed 100 lux of the other adapter do not count
                await until('the window counts as shaded', async () => (await value(harness, position)) === 20);
                expect((await db.getObjectAsync(`${old}.sunlit`))?.common.custom).to.deep.equal(custom);
                expect(await value(harness, `${old}.sunlit`)).to.equal(false);
                expect(await db.getObjectAsync(old)).to.be.an('object');
                expect(await db.getObjectAsync(`${old}.share`)).to.not.be.ok;

                await harness.states.setStateAsync('0_userdata.0.lux', { val: 100, ack: false });
                await until('the window counts as open again', async () => (await value(harness, position)) === 100);
            });
        });

        suite('a plan that changes while the adapter runs', getHarness => {
            it('takes over the new plan, survives a broken one and reads the next', async function () {
                this.timeout(90000);
                const harness = getHarness();
                const db = harness.objects;
                const window = `${NS}.windows.eg_w1`;
                const save = text => db.writeFileAsync('home3d.0', 'default/data.json', text);
                const position = wanted => async () => (await value(harness, `${window}.position`)) === wanted;
                // the sun would only be followed again after a minute: what happens before comes from the plan
                await start(harness, { interval: 60 });
                await until('the window counts as shaded', position(20));

                // the window sits in the north wall now
                const north = structuredClone(PLAN);
                north.plans.main.building.floors[0].openings[0].edge = 0;
                await save(JSON.stringify(north));
                await until('no sun through the window in the north', position(100));
                expect(await value(harness, `${window}.sunlit`)).to.equal(false);

                // half a file: the last plan stays in use
                await save('{"version": 2, "plans"');
                await sleep(1500);
                expect(harness.isAdapterRunning()).to.equal(true);
                expect(await value(harness, `${NS}.info.connection`)).to.equal(true);
                expect(await db.getObjectAsync(`${window}.position`)).to.be.an('object');

                await save(JSON.stringify(PLAN));
                await until('the window counts as shaded again', position(20));
            });
        });

        suite('a window that is switched off', getHarness => {
            it('loses its states, but not those with custom settings', async function () {
                this.timeout(90000);
                const harness = getHarness();
                const db = harness.objects;
                const window = `${NS}.windows.eg_w1`;
                const custom = { 'history.0': { enabled: true } };
                const common = { name: 'x', type: 'number', role: 'value', read: true, write: false };
                await db.setObjectAsync(window, { type: 'channel', common: { name: 'Window' }, native: {} });
                await db.setObjectAsync(`${window}.demand`, { type: 'state', common: { ...common, custom }, native: {} });
                await db.setObjectAsync(`${window}.share`, { type: 'state', common, native: {} });
                await harness.states.setStateAsync(`${window}.demand`, { val: 100, ack: true });
                await start(harness, { windows: { 'eg/w1': { setId: '', actualId: '', shade: null, enabled: false } } });
                await until('the zone is followed', async () => (await value(harness, `${NS}.zones.desk.sunlit`)) === true);
                expect((await db.getObjectAsync(`${window}.demand`))?.common.custom).to.deep.equal(custom);
                // a shutter control that follows it must not stay in sun protection for ever
                expect(await value(harness, `${window}.demand`)).to.equal(0);
                expect(await db.getObjectAsync(window)).to.be.an('object');
                expect(await db.getObjectAsync(`${window}.share`)).to.not.be.ok;
                expect(await db.getObjectAsync(`${window}.position`)).to.not.be.ok;
            });
        });

        suite('a zone in the sun, a window without a blind', getHarness => {
            it('shows in its own states what it would do', async function () {
                this.timeout(90000);
                const harness = getHarness();
                await start(harness, { shadePosition: 35 });

                const shading = `${NS}.windows.eg_w1.shading`;
                const position = `${NS}.windows.eg_w1.position`;
                // the position is the last state of a look that is written
                await until('the window counts as shaded', async () => (await value(harness, position)) === 35);
                expect(await value(harness, shading)).to.equal(true);
                expect(await value(harness, `${NS}.windows.eg_w1.share`)).to.be.greaterThan(0);
                expect(await value(harness, `${NS}.windows.eg_w1.demand`)).to.equal(100);
                // no blind was moved
                expect(await value(harness, BLIND)).to.equal(100);

                await harness.states.setStateAsync(`${NS}.enabled`, { val: false, ack: false });
                await until('the window counts as open again', async () => (await value(harness, position)) === 100);
                expect(await value(harness, shading)).to.equal(false);
                // switched off: nothing is wanted, though the sun still lies on the zone
                expect(await value(harness, `${NS}.windows.eg_w1.demand`)).to.equal(0);
                expect(await value(harness, `${NS}.windows.eg_w1.share`)).to.be.greaterThan(0);
            });
        });
    },
});
