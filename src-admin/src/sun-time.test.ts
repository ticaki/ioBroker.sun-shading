import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clockMinutes, clockText, coordinate, dayText, houseZone, minutesOf, timeOf } from './sun-time.ts';

void describe('time the sun is shown for', () => {
    void it('day and minutes give the time again', () => {
        for (const zone of ['Europe/Berlin', 'UTC', 'America/New_York', 'Asia/Kolkata', 'Pacific/Auckland']) {
            for (const day of ['2026-01-01', '2026-06-21', '2026-12-31']) {
                for (const minutes of [0, 785, 1439]) {
                    const t = timeOf(day, minutes, zone);
                    assert.ok(t !== undefined);
                    assert.equal(dayText(t, zone), day);
                    assert.equal(minutesOf(t, zone), minutes);
                }
            }
        }
    });
    void it('counts in the zone of the house, whatever the zone of the browser is', () => {
        assert.equal(timeOf('2026-06-21', 785, 'Europe/Berlin'), Date.UTC(2026, 5, 21, 11, 5));
        assert.equal(timeOf('2026-12-21', 785, 'Europe/Berlin'), Date.UTC(2026, 11, 21, 12, 5));
        assert.equal(dayText(Date.UTC(2026, 11, 31, 23, 30), 'Europe/Berlin'), '2027-01-01');
    });
    void it('days on which the clocks change', () => {
        assert.equal(timeOf('2026-03-29', 60, 'Europe/Berlin'), Date.UTC(2026, 2, 29, 0, 0));
        assert.equal(timeOf('2026-03-29', 180, 'Europe/Berlin'), Date.UTC(2026, 2, 29, 1, 0));
        // half past two does not exist on this day: an hour later
        assert.equal(timeOf('2026-03-29', 150, 'Europe/Berlin'), Date.UTC(2026, 2, 29, 1, 30));
        assert.equal(timeOf('2026-10-25', 240, 'Europe/Berlin'), Date.UTC(2026, 9, 25, 3, 0));
    });
    void it('the zone of the adapter counts, unless it says nothing', () => {
        assert.equal(houseZone('Europe/Berlin', 'UTC'), 'Europe/Berlin');
        assert.equal(houseZone('UTC', 'Europe/Berlin'), 'Europe/Berlin');
        assert.equal(houseZone('Etc/UTC', 'Europe/Berlin'), 'Europe/Berlin');
        assert.equal(houseZone(undefined, 'Europe/Berlin'), 'Europe/Berlin');
        assert.equal(houseZone('Nowhere/Town', 'Europe/Berlin'), 'Europe/Berlin');
    });
    void it('what is no day is not taken', () => {
        assert.equal(timeOf('', 0, 'UTC'), undefined);
        assert.equal(timeOf('21.06.2026', 0, 'UTC'), undefined);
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
