import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { WindowSetting } from '../../src/lib/settings';
import {
    changeWindow,
    ignoreWithoutBlind,
    settingOf,
    strayKeys,
    takeOver,
    watchAll,
    windowTitle,
    withoutKeys,
} from './window-rows.ts';

const blind = (setId: string, actualId = ''): WindowSetting => ({ setId, actualId, shade: null, enabled: true });

void describe('blinds of the windows', () => {
    const plan = [
        { key: 'f/a', cover: 'cover.a' },
        { key: 'f/b', cover: 'cover.b' },
        { key: 'f/c' },
        { key: 'roof/d', cover: 'cover.gone' },
    ];
    const covers = [
        { entity: 'cover.a', name: 'A', set: 'x.a.set', actual: 'x.a.actual' },
        { entity: 'cover.b', name: 'B', set: 'x.b.level', actual: 'x.b.level' },
    ];
    void it('a window without an entry has no blind but is switched on', () => {
        assert.deepEqual(settingOf({}, 'f/a'), blind(''));
        assert.deepEqual(changeWindow({}, 'f/a', { shade: 30 }), { 'f/a': { ...blind(''), shade: 30 } });
    });
    void it('states of home3d are taken over where nothing is entered', () => {
        const taken = takeOver({}, plan, covers);
        assert.equal(taken.filled, 2);
        assert.deepEqual(taken.windows, { 'f/a': blind('x.a.set', 'x.a.actual'), 'f/b': blind('x.b.level') });
    });
    void it('what the user entered stays', () => {
        const own = { 'f/a': { ...blind('my.state'), enabled: false, shade: 10 } };
        const taken = takeOver(own, plan, covers);
        assert.deepEqual(taken.windows['f/a'], {
            setId: 'my.state',
            actualId: 'x.a.actual',
            shade: 10,
            enabled: false,
        });
        assert.equal(takeOver(taken.windows, plan, covers).filled, 0);
    });
    void it('a window is called by its room and its name', () => {
        assert.equal(
            windowTitle({ name: 'fenster_1', roomName: 'Wohnzimmer', roof: false }, 'roof'),
            'Wohnzimmer – fenster_1',
        );
        assert.equal(windowTitle({ name: 'dachfenster_bad', roof: true }, 'roof'), 'roof – dachfenster_bad');
        assert.equal(windowTitle({ name: 'w1', roof: false }, 'roof'), 'w1');
        assert.equal(
            windowTitle({ name: 'Wohnzimmer links', roomName: 'Wohnzimmer', roof: false }, 'roof'),
            'Wohnzimmer links',
        );
    });
    void it('entries of windows that are gone', () => {
        const stored = { 'f/a': blind('1'), 'old/x': blind('2') };
        assert.deepEqual(strayKeys(stored, plan), ['old/x']);
        assert.deepEqual(withoutKeys(stored, ['old/x']), { 'f/a': blind('1') });
    });
});

void describe('ignoring windows', () => {
    const plan = [{ key: 'f/a' }, { key: 'f/b' }, { key: 'f/c' }];
    const stored = { 'f/a': blind('x.a.set'), 'f/c': { ...blind(''), shade: 30 } };

    void it('windows without a blind are switched off, those with one stay', () => {
        const ignored = ignoreWithoutBlind(stored, plan);
        assert.equal(ignored.changed, 2);
        assert.equal(ignored.windows['f/a'].enabled, true);
        assert.equal(ignored.windows['f/b'].enabled, false);
        assert.deepEqual(ignored.windows['f/c'], { setId: '', actualId: '', shade: 30, enabled: false });
        assert.equal(ignoreWithoutBlind(ignored.windows, plan).changed, 0);
    });
    void it('all windows can be switched on again, what was entered stays', () => {
        const all = watchAll(ignoreWithoutBlind(stored, plan).windows, plan);
        assert.equal(
            Object.values(all).every(w => w.enabled),
            true,
        );
        assert.equal(all['f/c'].shade, 30);
    });
});
