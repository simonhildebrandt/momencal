import { describe, expect, it } from 'vitest'
import { localDate, mondayOf, targetWeekStart, weekBounds, zonedToUtc } from '../src/lib/time'

const TZ = 'Australia/Melbourne'

describe('time helpers', () => {
  it('converts Melbourne wall-clock times either side of DST', () => {
    expect(zonedToUtc('2027-01-04', TZ).toISOString()).toBe('2027-01-03T13:00:00.000Z') // AEDT +11
    expect(zonedToUtc('2027-06-07', TZ, '09:15').toISOString()).toBe('2027-06-06T23:15:00.000Z') // AEST +10
  })

  it('finds local dates and Mondays', () => {
    expect(localDate('2026-12-24T14:00:00Z', TZ)).toBe('2026-12-25')
    expect(mondayOf('2027-01-10')).toBe('2027-01-04') // Sunday → previous Monday
    expect(mondayOf('2027-01-04')).toBe('2027-01-04')
  })

  it('targets the week starting 8–14 days out', () => {
    // Thu 24 Dec → Mon 4 Jan (11 days out)
    expect(targetWeekStart(new Date('2026-12-24T01:00:00Z'), TZ)).toBe('2027-01-04')
    // Sun 27 Dec → Mon 4 Jan (8 days out)
    expect(targetWeekStart(new Date('2026-12-27T01:00:00Z'), TZ)).toBe('2027-01-04')
    // Mon 28 Dec → Mon 11 Jan (14 days out)
    expect(targetWeekStart(new Date('2026-12-28T01:00:00Z'), TZ)).toBe('2027-01-11')
  })

  it('gives UTC bounds for a week', () => {
    const { start, end } = weekBounds('2027-01-04', TZ)
    expect(start.toISOString()).toBe('2027-01-03T13:00:00.000Z')
    expect(end.toISOString()).toBe('2027-01-10T13:00:00.000Z')
  })
})
