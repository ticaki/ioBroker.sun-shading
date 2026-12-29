/** Pure helpers for choosing the time the sun is shown for: a day of the calendar and minutes since midnight. */

const two = (n: number): string => String(n).padStart(2, '0');

/** The time zone of the browser. */
const browserZone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/**
 * The time zone of the house: the one the adapter reports, as some browsers hide theirs and say UTC. A server that
 * itself runs in UTC (a container without a zone) says nothing about the house, then the browser is asked.
 *
 * @param reported what stands in the state info.timezone of the adapter
 * @param browser time zone of the browser
 */
export function houseZone(reported: unknown, browser = browserZone()): string {
    if (typeof reported !== 'string' || !reported || /^(Etc\/)?(UTC|GMT|UCT|Universal|Zulu)$/i.test(reported)) {
        return browser;
    }
    try {
        return new Intl.DateTimeFormat('en', { timeZone: reported }).resolvedOptions().timeZone;
    } catch {
        return browser;
    }
}

const clocks = new Map<string, Intl.DateTimeFormat>();

/** What calendar and clock show at a time in a zone, written as if it were UTC (ms, whole minutes). */
function wallTime(t: number, zone: string): number {
    let clock = clocks.get(zone);
    if (!clock) {
        clock = new Intl.DateTimeFormat('en-US', {
            timeZone: zone,
            calendar: 'gregory',
            numberingSystem: 'latn',
            hourCycle: 'h23',
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
        });
        clocks.set(zone, clock);
    }
    const part: Record<string, number> = {};
    for (const { type, value } of clock.formatToParts(t)) {
        part[type] = Number(value);
    }
    return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute);
}

/** The day of a time in a zone as the date field has it: yyyy-mm-dd. */
export function dayText(t: number, zone: string): string {
    return new Date(wallTime(t, zone)).toISOString().slice(0, 10);
}

/** Minutes since midnight of a time in a zone. */
export function minutesOf(t: number, zone: string): number {
    const d = new Date(wallTime(t, zone));
    return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * The time at which the clocks of a zone show a day and minutes since its midnight.
 *
 * @param day yyyy-mm-dd
 * @param minutes minutes since midnight
 * @param zone time zone
 * @returns ms since 1970, or undefined if the day cannot be read
 */
export function timeOf(day: string, minutes: number, zone: string): number | undefined {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!m) {
        return undefined;
    }
    const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, minutes);
    // the difference to UTC is that of the time looked for, which is only known roughly at first
    const near = wall - (wallTime(wall, zone) - wall);
    return wall - (wallTime(near, zone) - near);
}

/** Minutes since midnight as hh:mm. */
export function clockText(minutes: number): string {
    const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    return `${two(Math.floor(m / 60))}:${two(m % 60)}`;
}

/** Minutes since midnight of what a time field holds (hh:mm), or undefined while it is not complete. */
export function clockMinutes(clock: string): number | undefined {
    const m = /^(\d{2}):(\d{2})/.exec(clock);
    return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

/** A coordinate as it is stored in the system settings, or undefined if none is set. */
export function coordinate(v: unknown, limit: number): number | undefined {
    const n = typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : v;
    return typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit ? n : undefined;
}
