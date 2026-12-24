import { describe, expect, it } from 'vitest'
import { busyEvents, matchesPattern, prefilter } from '../src/lib/ical'

// Shaped like a Google Calendar "secret address" feed.
const FEED = [
  'BEGIN:VCALENDAR',
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'VERSION:2.0',
  'X-WR-TIMEZONE:Australia/Melbourne',
  'BEGIN:VTIMEZONE',
  'TZID:Australia/Melbourne',
  'X-LIC-LOCATION:Australia/Melbourne',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+1100',
  'TZOFFSETTO:+1000',
  'TZNAME:AEST',
  'DTSTART:19700405T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=1SU',
  'END:STANDARD',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+1000',
  'TZOFFSETTO:+1100',
  'TZNAME:AEDT',
  'DTSTART:19701004T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=1SU',
  'END:DAYLIGHT',
  'END:VTIMEZONE',
  // Ancient one-off: should be dropped by the prefilter.
  'BEGIN:VEVENT',
  'DTSTART:20150301T230000Z',
  'DTEND:20150302T000000Z',
  'UID:old@google.com',
  'SUMMARY:Ancient history',
  'END:VEVENT',
  // Weekly Monday 17:00–18:00 Melbourne, with one date skipped and one moved.
  'BEGIN:VEVENT',
  'DTSTART;TZID=Australia/Melbourne:20240101T170000',
  'DTEND;TZID=Australia/Melbourne:20240101T180000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO',
  'EXDATE;TZID=Australia/Melbourne:20270111T170000',
  'UID:weekly@google.com',
  'SUMMARY:Team sync',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Australia/Melbourne:20270119T120000',
  'DTEND;TZID=Australia/Melbourne:20270119T130000',
  'RECURRENCE-ID;TZID=Australia/Melbourne:20270118T170000',
  'UID:weekly@google.com',
  'SUMMARY:Team sync (moved)',
  'END:VEVENT',
  // A series that ended long ago: dropped by the prefilter.
  'BEGIN:VEVENT',
  'DTSTART:20180101T080000Z',
  'DTEND:20180101T090000Z',
  'RRULE:FREQ=DAILY;UNTIL=20190101T000000Z',
  'UID:finished@google.com',
  'SUMMARY:Finished series',
  'END:VEVENT',
  // All-day: ignored.
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20270105',
  'DTEND;VALUE=DATE:20270106',
  'UID:allday@google.com',
  'SUMMARY:Public holiday',
  'END:VEVENT',
  // Marked "free": ignored.
  'BEGIN:VEVENT',
  'DTSTART:20270106T000000Z',
  'DTEND:20270106T010000Z',
  'TRANSP:TRANSPARENT',
  'UID:free@google.com',
  'SUMMARY:Reminder',
  'END:VEVENT',
  // A booked class.
  'BEGIN:VEVENT',
  'DTSTART:20270106T063000Z',
  'DTEND:20270106T071500Z',
  'UID:pilates@google.com',
  'SUMMARY:BURN | Strength & Flow',
  'LOCATION:Do Pilates Kensington',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n')

const start = new Date('2027-01-04T00:00:00+11:00')
const end = new Date('2027-01-25T00:00:00+11:00')

describe('prefilter', () => {
  it('drops events and series that ended before the window', () => {
    const out = prefilter(FEED, start)
    expect(out).not.toContain('Ancient history')
    expect(out).not.toContain('Finished series')
    expect(out).toContain('Team sync')
    expect(out).toContain('BEGIN:VTIMEZONE')
    expect(out.trim().endsWith('END:VCALENDAR')).toBe(true)
  })
})

describe('busyEvents', () => {
  const events = busyEvents(FEED, start, end)
  const fmt = events.map(e => `${e.start.toISOString()} ${e.summary}`)

  it('expands the weekly series in Melbourne time, honouring EXDATE and moved occurrences', () => {
    expect(fmt).toEqual([
      '2027-01-04T06:00:00.000Z Team sync',        // Mon 4 Jan 17:00 AEDT
      '2027-01-06T06:30:00.000Z BURN | Strength & Flow',
      // Mon 11 Jan skipped (EXDATE)
      '2027-01-19T01:00:00.000Z Team sync (moved)', // Mon 18 Jan moved to Tue 19 Jan 12:00
    ])
  })

  it('leaves out all-day and free events', () => {
    expect(fmt.join()).not.toContain('Public holiday')
    expect(fmt.join()).not.toContain('Reminder')
  })
})

describe('matchesPattern', () => {
  const ev = (summary: string, location = '') => ({ summary, location })

  it('matches any comma-separated term in the title, ignoring case', () => {
    expect(matchesPattern(ev('Pilates - BURN'), 'pilates')).toBe(true)
    expect(matchesPattern(ev('Reformer class'), 'pilates, reformer')).toBe(true)
    expect(matchesPattern(ev('Dentist'), 'pilates')).toBe(false)
  })

  it('matches the location too', () => {
    expect(matchesPattern(ev('BURN | Strength & Flow', 'Do Pilates Kensington'), 'pilates')).toBe(true)
    expect(matchesPattern(ev('Lunch', 'Cafe Kensington'), 'pilates')).toBe(false)
  })

  it('finds the location in a parsed feed', () => {
    const [booking] = busyEvents(FEED, start, end).filter(e => e.location)
    expect(booking).toMatchObject({ location: 'Do Pilates Kensington' })
    expect(matchesPattern(booking, 'pilates')).toBe(true)
  })
})
