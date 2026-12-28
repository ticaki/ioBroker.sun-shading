import { expect } from 'chai';
import { stateUsages, windowNames } from './usages';

const NATIVE = {
    windows: {
        'eg/w1': { setId: 'hm.0.a.LEVEL', actualId: '', enabled: true },
        'eg/w2': { setId: 'hm.0.b.SET', actualId: 'hm.0.b.ACTUAL', enabled: false },
        'eg/w3': { setId: '', actualId: 'hm.0.c.ACTUAL', enabled: true },
    },
    sensors: [
        { id: 'weather.0.lux', name: 'Lux', on: 30000, off: 20000, enabled: true },
        { id: 'weather.0.wind', name: '', on: 5, off: 8, enabled: false },
    ],
};

describe('usages', () => {
    it('reports the blinds and the sensors', () => {
        const names = windowNames([{ key: 'eg/w1', name: 'Window', roomName: 'Living room' }]);
        const { version, usages } = stateUsages('sun-shading.0', NATIVE, { lang: 'de' }, names);
        expect(version).to.equal(1);
        expect(usages.map(u => [u.id, u.access.join('+'), u.where.join(' › '), u.active])).to.deep.equal([
            ['hm.0.a.LEVEL', 'read+write', 'Rollläden › Living room: Window › fahren', true],
            ['hm.0.b.SET', 'write', 'Rollläden › eg/w2 › fahren', false],
            ['hm.0.b.ACTUAL', 'read', 'Rollläden › eg/w2 › aktuelle Position', false],
            // a position without a state to move the blind is not read
            ['hm.0.c.ACTUAL', 'read', 'Rollläden › eg/w3 › aktuelle Position', false],
            ['weather.0.lux', 'read', 'Sensoren › Lux', true],
            ['weather.0.wind', 'read', 'Sensoren › weather.0.wind', false],
        ]);
        expect(usages[0].objectId).to.equal('system.adapter.sun-shading.0');
        expect(usages[0].link).to.equal('#tab-instances/config/system.adapter.sun-shading.0');
    });

    it('answers only for the ids asked for, in English if the language is not known', () => {
        const { usages } = stateUsages('sun-shading.0', NATIVE, { ids: ['weather.0.lux', 'x.0.y'], lang: 'xx' });
        expect(usages.map(u => [u.id, u.where])).to.deep.equal([['weather.0.lux', ['Sensors', 'Lux']]]);
    });

    it('survives settings that are none', () => {
        expect(stateUsages('sun-shading.0', undefined).usages).to.deep.equal([]);
        expect(stateUsages('sun-shading.0', { windows: 5, sensors: 'x' }, { ids: [] }).usages).to.deep.equal([]);
    });
});
