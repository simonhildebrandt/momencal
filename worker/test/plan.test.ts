import { describe, expect, it } from 'vitest'
import { planWeek, type PlanSession } from '../src/lib/plan'

const session = (id: number, start: string, extra: Partial<PlanSession> = {}): PlanSession => ({
  id, name: 'BUILD | Flow | All Levels', category: 'BUILD', level: 'All Levels', teacher: 'T',
  starts_at: start, ends_at: new Date(Date.parse(start) + 45 * 60_000).toISOString(),
  duration_minutes: 45, capacity: 10, remaining: 5, waitlist_full: false, is_cancelled: false,
  link: `https://momence.com/s/${id}`, ...extra,
})

const people = [{ id: 1, name: 'Simon' }, { id: 2, name: 'Amanda' }]
const week = { weekStart: new Date('2027-01-03T13:00:00Z'), weekEnd: new Date('2027-01-10T13:00:00Z') }
const now = new Date('2026-12-24T00:00:00Z')

describe('planWeek', () => {
  it('marks classes both of you can make, with room for two, as candidates', () => {
    const { sessions } = planWeek({
      sessions: [
        session(1, '2027-01-04T06:30:00Z'),
        session(2, '2027-01-04T07:30:00Z', { remaining: 1 }),
        session(3, '2027-01-05T06:30:00Z', { is_cancelled: true }),
      ],
      people, blocks: [], votes: [], now, expectedPeople: 2, ...week,
    })
    expect(sessions.map(s => [s.id, s.candidate])).toEqual([[1, true], [2, false], [3, false]])
  })

  it('rules out classes that clash with another event', () => {
    const { sessions } = planWeek({
      sessions: [session(1, '2027-01-04T06:30:00Z')],
      people,
      blocks: [{ user_id: 2, starts_at: '2027-01-04T07:00:00Z', ends_at: '2027-01-04T08:00:00Z', is_booking: false }],
      votes: [], now, expectedPeople: 2, ...week,
    })
    expect(sessions[0].people[2].availability).toBe('busy')
    expect(sessions[0].candidate).toBe(false)
  })

  it('only warns about events close to a class, without ruling it out', () => {
    const { sessions } = planWeek({
      sessions: [session(1, '2027-01-04T06:30:00Z')],
      people,
      blocks: [{ user_id: 2, starts_at: '2027-01-04T05:30:00Z', ends_at: '2027-01-04T06:20:00Z', is_booking: false }],
      votes: [], now, expectedPeople: 2, ...week,
    })
    expect(sessions[0].people[2]).toMatchObject({ availability: 'free', tight: true })
    expect(sessions[0].people[1].tight).toBe(false)
    expect(sessions[0].candidate).toBe(true)
  })

  it('recognises bookings, needs fewer spots, and counts them against the quota', () => {
    const { sessions, people: pw } = planWeek({
      sessions: [session(1, '2027-01-04T06:30:00Z', { remaining: 1 }), session(2, '2027-01-04T07:15:00Z'), session(3, '2027-01-04T07:30:00Z')],
      people,
      blocks: [{ user_id: 1, starts_at: '2027-01-04T06:30:00Z', ends_at: '2027-01-04T07:15:00Z', is_booking: true }],
      votes: [{ user_id: 1, session_id: 1, vote: 'yes' }, { user_id: 2, session_id: 1, vote: 'yes' }],
      now, expectedPeople: 2, ...week,
    })
    expect(sessions[0].people[1].availability).toBe('booked')
    expect(sessions[0].spotsNeeded).toBe(1)
    expect(sessions[0].candidate).toBe(true)
    expect(sessions[0].agreed).toBe(true)
    // Simon's booking ends 07:15: a class straight after is still an option, flagged as tight;
    // one starting 15 minutes later isn't flagged.
    expect(sessions[1].people[1]).toMatchObject({ availability: 'free', tight: true })
    expect(sessions[1].candidate).toBe(true)
    expect(sessions[2].people[1]).toMatchObject({ availability: 'free', tight: false })
    expect(pw.map(p => p.bookings)).toEqual([1, 0])
  })

  it('does not treat one person\'s yes as agreement before the other has signed in', () => {
    const args = {
      sessions: [session(1, '2027-01-04T06:30:00Z')],
      people: [people[0]],
      blocks: [],
      votes: [{ user_id: 1, session_id: 1, vote: 'yes' as const }],
      now, ...week,
    }
    expect(planWeek({ ...args, expectedPeople: 2 }).sessions[0].agreed).toBe(false)
    expect(planWeek({ ...args, expectedPeople: 1 }).sessions[0].agreed).toBe(true)
  })
})
