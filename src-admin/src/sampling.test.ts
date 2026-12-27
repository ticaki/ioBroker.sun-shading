import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { limitedGrid, litShare, thin, zoneSurface } from './sampling.ts';

void describe('sampling of a zone', () => {
    const sofa = { w: 2, d: 1, bottom: 0, top: 0.5 };
    void it('surface of a box and of a flat patch', () => {
        assert.equal(zoneSurface(sofa), 7);
        assert.equal(zoneSurface({ w: 2, d: 1, bottom: 0, top: 0 }), 4);
    });
    void it('the grid stays as set while the points are few enough', () => {
        assert.equal(limitedGrid(sofa, 0.1, 1000), 0.1);
        const wide = limitedGrid(sofa, 0.01, 700);
        assert.ok(Math.abs(wide - 0.1) < 1e-9);
        assert.ok(zoneSurface(sofa) / wide ** 2 <= 700 + 1e-6);
    });
    void it('share of the sunward points that lie in the sun', () => {
        assert.equal(litShare({ facing: 4, lit: 3 }), 75);
        assert.equal(litShare({ facing: 0, lit: 0 }), 0);
    });
    void it('thinning spreads over the whole list', () => {
        const all = Array.from({ length: 100 }, (_, i) => i);
        assert.deepEqual(thin(all, 4), [12, 37, 62, 87]);
        assert.deepEqual(thin([1, 2], 5), [1, 2]);
        assert.deepEqual(thin(all, 0), []);
    });
});
