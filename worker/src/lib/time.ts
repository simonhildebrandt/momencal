// Date helpers that work in the studio's time zone without a date library.
// "Local dates" are plain 'YYYY-MM-DD' strings in that zone.

const DAY_MS = 24 * 60 * 60 * 1000

function parts(utcMs: number, tz: string) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const p: Record<string, string> = {}
  for (const { type, value } of fmt.formatToParts(new Date(utcMs))) p[type] = value
  return p
}

/** Offset of `tz` from UTC at the given instant, in ms (Melbourne in summer: +11h). */
export function tzOffsetMs(utcMs: number, tz: string): number {
  const p = parts(utcMs, tz)
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return asUtc - Math.floor(utcMs / 1000) * 1000
}

export function localDate(instant: Date | string | number, tz: string): string {
  const p = parts(new Date(instant).getTime(), tz)
  return `${p.year}-${p.month}-${p.day}`
}

/** UTC instant of a wall-clock time in `tz`. */
export function zonedToUtc(date: string, tz: string, time = '00:00'): Date {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  let utc = guess - tzOffsetMs(guess, tz)
  // A second pass settles the answer when the guess sits across a DST change.
  utc = guess - tzOffsetMs(utc, tz)
  return new Date(utc)
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) + n * DAY_MS).toISOString().slice(0, 10)
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** The Monday on or before `date`. */
export function mondayOf(date: string): string {
  return addDays(date, -((dayOfWeek(date) + 6) % 7))
}

/**
 * The week we're planning: we book 1.5–2 weeks ahead and quotas reset on Mondays,
 * so it's the Monday–Sunday week that starts 8–14 days from today.
 */
export function targetWeekStart(now: Date, tz: string): string {
  return mondayOf(addDays(localDate(now, tz), 14))
}

/** UTC bounds of the Monday–Sunday week starting on `monday`. */
export function weekBounds(monday: string, tz: string): { start: Date; end: Date } {
  return { start: zonedToUtc(monday, tz), end: zonedToUtc(addDays(monday, 7), tz) }
}

/** Hour of the day (0–23) in `tz`. */
export function localHour(instant: Date, tz: string): number {
  return Number(parts(instant.getTime(), tz).hour)
}
