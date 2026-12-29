import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_VIEW, parseView } from './view-store.ts';

void describe('the view the browser remembers', () => {
    void it('comes back as it was stored', () => {
        const view = { ...DEFAULT_VIEW, roof: 'solid', ceilings: 'hidden', furniture: false, spotlight: true } as const;
        assert.deepEqual(parseView(JSON.stringify(view)), view);
    });
    void it('is the default where nothing or nonsense is stored', () => {
        for (const text of [null, '', '{', '5', 'null', '{"roof":"hidden","ceilings":7,"rays":"no"}']) {
            assert.deepEqual(parseView(text), DEFAULT_VIEW);
        }
    });
});
