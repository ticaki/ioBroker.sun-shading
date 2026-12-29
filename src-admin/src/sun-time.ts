/** Pure helpers for choosing the time the sun is shown for: a day of the calendar and minutes since midnight. */

const two = (n: number): string => String(n).padStart(2, '0');

/** The day of a time as the date field has it: yyyy-mm-dd, in the time of the browser. */
export function dayText(t: number): string {
    const d = new Date(t);
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Minutes since midnight of a time, in the time of the browser. */
export function minutesOf(t: number): number {
    const d = new Date(t);
    return d.getHours() * 60 + d.getMinutes();
}

/**
 * The time of a day and minutes since its midnight, in the time of the browser.
 *
 * @param day yyyy-mm-dd
 * @param minutes minutes since midnight
 * @returns ms since 1970, or undefined if the day cannot be read
 */
export function timeOf(day: string, minutes: number): number | undefined {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!m) {
        return undefined;
    }
    const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, minutes, 0, 0).getTime();
    return Number.isFinite(t) ? t : undefined;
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
