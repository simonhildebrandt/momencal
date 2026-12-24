import ICAL from 'ical.js'

export interface CalendarEvent {
  start: Date
  end: Date
  summary: string
  location: string
}

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_ITERATIONS_PER_SERIES = 20000

/** First 'YYYYMMDD' date on a property line like `DTSTART;TZID=X:20261224T090000`. */
function lineDate(block: string, prop: string): string | null {
  const m = block.match(new RegExp(`^${prop}[;:][^\\r\\n]*?(\\d{8})(T\\d{6}Z?)?\\s*$`, 'm'))
  return m ? m[1] : null
}

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, '')
}

/**
 * A long-lived Google calendar holds years of history, and parsing all of it is the
 * expensive part of a sync (Workers' free plan allows 10 ms of CPU). This trims the
 * feed to events that could reach the window, using cheap string checks, before the
 * real parse.
 */
export function prefilter(ics: string, windowStart: Date): string {
  const cutoff = ymd(new Date(windowStart.getTime() - DAY_MS))
  const firstEvent = ics.indexOf('BEGIN:VEVENT')
  if (firstEvent < 0) return ics

  const head = ics.slice(0, firstEvent) // VCALENDAR header + VTIMEZONEs
  const kept: string[] = []
  let pos = firstEvent
  while (true) {
    const begin = ics.indexOf('BEGIN:VEVENT', pos)
    if (begin < 0) break
    const endTag = ics.indexOf('END:VEVENT', begin)
    if (endTag < 0) break
    const end = endTag + 'END:VEVENT'.length
    const block = ics.slice(begin, end)
    pos = end

    const isRecurring = /^(RRULE|RDATE)[;:]/m.test(block)
    const until = block.match(/^RRULE:.*UNTIL=(\d{8})/m)?.[1]
    const last = lineDate(block, 'DTEND') ?? lineDate(block, 'DTSTART')
    // An edited occurrence of a series: keep it if it was, or now is, near the window,
    // so a moved occurrence doesn't reappear at its original time.
    const original = lineDate(block, 'RECURRENCE-ID')

    if (isRecurring) {
      if (!until || until >= cutoff) kept.push(block)
    } else if (!last || last >= cutoff || (original && original >= cutoff)) {
      kept.push(block)
    }
  }
  return `${head}${kept.join('\r\n')}\r\nEND:VCALENDAR\r\n`
}

/**
 * Timed events overlapping [windowStart, windowEnd), with recurrences expanded.
 * All-day events, cancelled events and events marked "free" are left out: they
 * don't stop us going to a class.
 */
export function busyEvents(ics: string, windowStart: Date, windowEnd: Date): CalendarEvent[] {
  const root = new ICAL.Component(ICAL.parse(prefilter(ics, windowStart)))

  for (const tz of root.getAllSubcomponents('vtimezone')) {
    ICAL.TimezoneService.register(tz)
  }

  // Group instances by UID: the series' master plus any individually edited occurrences.
  const masters = new Map<string, ICAL.Component>()
  const exceptions = new Map<string, ICAL.Component[]>()
  const singles: ICAL.Component[] = []
  for (const vevent of root.getAllSubcomponents('vevent')) {
    const uid = String(vevent.getFirstPropertyValue('uid') ?? '')
    if (vevent.hasProperty('recurrence-id')) {
      exceptions.set(uid, [...(exceptions.get(uid) ?? []), vevent])
    } else if (vevent.hasProperty('rrule') || vevent.hasProperty('rdate')) {
      masters.set(uid, vevent)
    } else {
      singles.push(vevent)
    }
  }

  const out: CalendarEvent[] = []
  const consider = (item: ICAL.Event, start: ICAL.Time, end: ICAL.Time) => {
    if (start.isDate) return // all-day
    if (String(item.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return
    if (String(item.component.getFirstPropertyValue('transp') ?? '').toUpperCase() === 'TRANSPARENT') return
    const s = start.toJSDate()
    const e = end.toJSDate()
    if (e <= windowStart || s >= windowEnd) return
    out.push({ start: s, end: e, summary: item.summary ?? '', location: item.location ?? '' })
  }

  for (const vevent of singles) {
    const ev = new ICAL.Event(vevent)
    consider(ev, ev.startDate, ev.endDate)
  }

  for (const [uid, master] of masters) {
    const series = new ICAL.Event(master)
    for (const ex of exceptions.get(uid) ?? []) series.relateException(ex)
    exceptions.delete(uid)

    const it = series.iterator()
    for (let i = 0, next: ICAL.Time | null; i < MAX_ITERATIONS_PER_SERIES && (next = it.next()); i++) {
      if (next.toJSDate() >= windowEnd) break
      const occ = series.getOccurrenceDetails(next)
      consider(occ.item, occ.startDate, occ.endDate)
    }
  }

  // Edited occurrences whose series ended before the window: treat as one-offs.
  for (const orphans of exceptions.values()) {
    for (const vevent of orphans) {
      const ev = new ICAL.Event(vevent)
      consider(ev, ev.startDate, ev.endDate)
    }
  }

  return out.sort((a, b) => a.start.getTime() - b.start.getTime())
}

/**
 * Does this event look like a pilates booking? "pilates, reformer" matches either word,
 * case-insensitively, in the title or the location (Do Pilates' booking emails create events
 * whose title doesn't mention pilates, but whose location is "Do Pilates Kensington").
 */
export function matchesPattern(event: { summary: string; location: string }, pattern: string): boolean {
  const terms = pattern.split(',').map(t => t.trim().toLowerCase()).filter(Boolean)
  const text = `${event.summary}\n${event.location}`.toLowerCase()
  return terms.some(t => text.includes(t))
}
