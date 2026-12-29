import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { changeSensor, isInverted, isLux, newSensor, readSaid, sensorRows, sunlightState } from './sensor-rows.ts';

void describe('sensors', () => {
    void it('a row without a state is kept, what is no row is not', () => {
        assert.deepEqual(
            sensorRows([{ name: 'Lux' }, 'x', null, { id: ' a.b ', on: '30000', off: 15000, windows: ['f/w', 3] }]),
            [
                { id: '', name: 'Lux', on: 0, off: 0, windows: [], enabled: true },
                { id: 'a.b', name: '', on: 30000, off: 15000, windows: ['f/w'], enabled: true },
            ],
        );
        assert.deepEqual(sensorRows(undefined), []);
    });
    void it('the place of a light sensor is kept', () => {
        const place = { floor: 'f', x: 1, z: 2, height: 0, tilt: 0, direction: 180 };
        assert.deepEqual(sensorRows([{ id: 'a.b', place }])[0].place, place);
        assert.equal('place' in sensorRows([{ id: 'a.b', place: 5 }])[0], false);
    });
    void it('lux is recognised by its unit', () => {
        assert.deepEqual(['lx', ' Lux', 'W/m²', '', undefined].map(isLux), [true, true, false, false, false]);
    });
    void it('what the adapter says about the sensors', () => {
        assert.deepEqual(readSaid('{"a.b":true,"c":1,"d":false}'), { 'a.b': true, d: false });
        assert.deepEqual([readSaid(undefined), readSaid('['), readSaid('null')], [{}, {}, {}]);
    });
    void it('one row changes', () => {
        const rows = [newSensor('a'), newSensor('b')];
        assert.deepEqual(changeSensor(rows, 1, { on: 5 })[1], { ...newSensor('b'), on: 5 });
        assert.equal(changeSensor(rows, 1, { on: 5 })[0], rows[0]);
    });
    void it('a sensor that must stay under a limit', () => {
        assert.equal(isInverted({ on: 30000, off: 15000 }), false);
        assert.equal(isInverted({ on: 40, off: 50 }), true);
        assert.equal(isInverted({ on: 40, off: 40 }), true);
        // not filled in yet
        assert.equal(isInverted({ on: 0, off: 0 }), false);
    });
    void it('the sunlight state of home3d', () => {
        const data = {
            plans: {
                main: { building: { settings: { sunlight_entity: 'sensor.sun' } } },
                other: { building: { settings: {} } },
            },
            mappings: [
                { entity_id: 'cover.a', state: 'x.cover' },
                { entity_id: 'sensor.sun', name: 'Brightness', state: 'weather.0.radiation' },
            ],
        };
        assert.deepEqual(sunlightState(data, 'main'), { id: 'weather.0.radiation', name: 'Brightness' });
        assert.deepEqual(sunlightState(data, ''), { id: 'weather.0.radiation', name: 'Brightness' });
        assert.equal(sunlightState(data, 'other'), undefined);
        assert.equal(sunlightState({ ...data, mappings: [] }, 'main'), undefined);
        assert.equal(sunlightState(undefined, 'main'), undefined);
    });
});
