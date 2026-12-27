import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { changeSensor, isInverted, newSensor, sensorRows, sunlightState } from './sensor-rows.ts';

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
