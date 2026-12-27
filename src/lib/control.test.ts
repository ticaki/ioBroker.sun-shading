import { expect } from 'chai';
import { IDLE, readMemory, sensorAgrees, shutterStep, type ShutterMemory, type ShutterRules } from './control';

const MIN = 60_000;
const RULES: ShutterRules = {
    shade: 20,
    open: 100,
    delayOn: 2 * MIN,
    delayOff: 15 * MIN,
    endAction: 'restore',
    tolerance: 2,
    settle: 3 * MIN,
};

/**
 * Runs a blind through a row of looks: [minute, sun on a zone, position]. Returns what was sent at which minute.
 *
 * @param looks the looks in the order of their minutes
 * @param rules how this blind is shaded
 * @param start what was remembered before the first look
 */
function run(
    looks: [number, boolean, number | undefined][],
    rules: ShutterRules = RULES,
    start: ShutterMemory = IDLE,
): { sent: [number, number][]; memory: ShutterMemory } {
    let memory = start;
    const sent: [number, number][] = [];
    for (const [minute, need, position] of looks) {
        const step = shutterStep(memory, rules, { now: minute * MIN, need, position });
        memory = step.memory;
        if (step.set !== undefined) {
            sent.push([minute, step.set]);
        }
    }
    return { sent, memory };
}

describe('shutterStep', () => {
    it('shades after the sun was there long enough and goes back after it was gone long enough', () => {
        const { sent, memory } = run([
            [0, true, 100],
            [1, true, 100],
            [2, true, 100],
            [10, true, 20],
            [11, false, 20],
            [20, false, 20],
            [26, false, 20],
        ]);
        expect(sent).to.deep.equal([
            [2, 20],
            [26, 100],
        ]);
        expect(memory.phase).to.equal('idle');
    });

    it('goes back to where the blind stood, not just open', () => {
        const { sent } = run([
            [0, true, 60],
            [2, true, 60],
            [5, false, 20],
            [20, false, 20],
        ]);
        expect(sent).to.deep.equal([
            [2, 20],
            [20, 60],
        ]);
    });

    it('a short sun does nothing', () => {
        const { sent, memory } = run([
            [0, true, 100],
            [1, false, 100],
            [2, true, 100],
            [3, true, 100],
        ]);
        expect(sent).to.deep.equal([]);
        expect(memory.phase).to.equal('waitOn');
    });

    it('a cloud shorter than the wait does not move the blind twice', () => {
        const { sent, memory } = run([
            [0, true, 100],
            [2, true, 100],
            [10, false, 20],
            [20, true, 20],
            [40, true, 20],
        ]);
        expect(sent).to.deep.equal([[2, 20]]);
        expect(memory.phase).to.equal('shading');
        expect(memory.restore).to.equal(100);
    });

    it('leaves a blind alone that is already further down, and does not open it afterwards', () => {
        const { sent, memory } = run([
            [0, true, 0],
            [2, true, 0],
            [10, false, 0],
            [30, false, 0],
        ]);
        expect(sent).to.deep.equal([]);
        expect(memory.phase).to.equal('idle');
    });

    it('somebody opens the blind while it shades: hands off until the sun was gone', () => {
        const { sent, memory } = run([
            [0, true, 100],
            [2, true, 100],
            [10, true, 20],
            [12, true, 100],
            [30, true, 100],
            [40, false, 100],
        ]);
        expect(sent).to.deep.equal([[2, 20]]);
        expect(memory.phase).to.equal('held');
        const later = run(
            [
                [60, false, 100],
                [61, true, 100],
                [63, true, 100],
            ],
            RULES,
            memory,
        );
        // the sun was gone for more than the wait: the next sun shades again
        expect(later.sent).to.deep.equal([[63, 20]]);
    });

    it('a blind still on its way does not count as moved by somebody', () => {
        const { memory } = run([
            [0, true, 100],
            [2, true, 100],
            [3, true, 70],
            [4, true, 35],
        ]);
        expect(memory.phase).to.equal('shading');
    });

    it('somebody moves the blind while the adapter waits to open it: it stays', () => {
        const { sent } = run([
            [0, true, 100],
            [2, true, 100],
            [10, false, 20],
            [12, false, 0],
            [30, false, 0],
        ]);
        expect(sent).to.deep.equal([[2, 20]]);
    });

    it('can open the blind or leave it when the sun is gone', () => {
        const looks: [number, boolean, number][] = [
            [0, true, 60],
            [2, true, 60],
            [5, false, 20],
            [20, false, 20],
        ];
        expect(run(looks, { ...RULES, endAction: 'open' }).sent[1]).to.deep.equal([20, 100]);
        expect(run(looks, { ...RULES, endAction: 'none' }).sent).to.deep.equal([[2, 20]]);
    });

    it('works with blinds that count the other way round', () => {
        const rules = { ...RULES, shade: 80, open: 0 };
        expect(
            run(
                [
                    [0, true, 0],
                    [2, true, 0],
                    [5, false, 80],
                    [20, false, 80],
                ],
                rules,
            ).sent,
        ).to.deep.equal([
            [2, 80],
            [20, 0],
        ]);
        // already closed
        expect(
            run(
                [
                    [0, true, 100],
                    [2, true, 100],
                ],
                rules,
            ).sent,
        ).to.deep.equal([]);
    });

    it('moves a blind whose position is not known, and opens it afterwards', () => {
        const { sent } = run([
            [0, true, undefined],
            [2, true, undefined],
            [5, false, undefined],
            [20, false, undefined],
        ]);
        expect(sent).to.deep.equal([
            [2, 20],
            [20, 100],
        ]);
    });

    it('without waiting times it moves at once', () => {
        const rules = { ...RULES, delayOn: 0, delayOff: 0 };
        expect(run([[0, true, 100]], rules).sent).to.deep.equal([[0, 20]]);
    });
});

describe('readMemory', () => {
    it('keeps what was remembered over a restart', () => {
        const memory: ShutterMemory = { phase: 'shading', since: 5, restore: 60, moved: 5 };
        expect(readMemory(JSON.parse(JSON.stringify(memory)))).to.deep.include(memory);
    });

    it('starts over with what it cannot read', () => {
        expect(readMemory(undefined)).to.deep.equal(IDLE);
        expect(readMemory({ phase: 'flying' })).to.deep.equal(IDLE);
    });
});

describe('sensorAgrees', () => {
    it('agrees from the upper limit on and until the value fell under the lower one', () => {
        expect(sensorAgrees(false, 35000, 30000, 15000)).to.equal(true);
        expect(sensorAgrees(true, 20000, 30000, 15000)).to.equal(true);
        expect(sensorAgrees(false, 20000, 30000, 15000)).to.equal(false);
        expect(sensorAgrees(true, 14000, 30000, 15000)).to.equal(false);
    });

    it('counts the other way round for a sensor that must stay low', () => {
        // wind: fine up to 30, too much above 40
        expect(sensorAgrees(false, 25, 30, 40)).to.equal(true);
        expect(sensorAgrees(true, 35, 30, 40)).to.equal(true);
        expect(sensorAgrees(true, 45, 30, 40)).to.equal(false);
        expect(sensorAgrees(false, 35, 30, 40)).to.equal(false);
    });

    it('keeps what it said while the value is not known', () => {
        expect(sensorAgrees(true, undefined, 10, 5)).to.equal(true);
        expect(sensorAgrees(false, undefined, 10, 5)).to.equal(false);
    });
});
