import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clockMinutes, clockText, coordinate, dayText, minutesOf, timeOf } from './sun-time.ts';

void describe('time the sun is shown for', () => {
    void it('day and minutes give the time again', () => {
        const t = timeOf('2026-06-21', 13 * 60 + 5);
        assert.ok(t !== undefined);
        assert.equal(dayText(t), '2026-06-21');
        assert.equal(minutesOf(t), 785);
        assert.equal(new Date(t).getHours(), 13);
    });
    void it('what is no day is not taken', () => {
        assert.equal(timeOf('', 0), undefined);
        assert.equal(timeOf('21.06.2026', 0), undefined);
    });
    void it('clock', () => {
        assert.equal(clockText(0), '00:00');
        assert.equal(clockText(785), '13:05');
        assert.equal(clockText(1440), '00:00');
    });
    void it('what a time field holds', () => {
        assert.equal(clockMinutes('13:05'), 785);
        assert.equal(clockMinutes('00:00'), 0);
        assert.equal(clockMinutes(''), undefined);
        assert.equal(clockMinutes('24:00'), undefined);
    });
    void it('coordinates of the system settings', () => {
        assert.equal(coordinate(50.5, 90), 50.5);
        assert.equal(coordinate('7,25', 180), 7.25);
        assert.equal(coordinate('', 90), undefined);
        assert.equal(coordinate(undefined, 90), undefined);
        assert.equal(coordinate(120, 90), undefined);
        assert.equal(coordinate(0, 90), 0);
    });
});
