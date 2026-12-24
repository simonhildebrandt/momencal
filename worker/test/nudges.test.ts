import { describe, expect, it } from 'vitest'
import { planWeek, type PlanBlock, type PlanSession, type PlanVote } from '../src/lib/plan'
import { scheduledNudges, voteNudges } from '../src/lib/nudges'

const tz = 'Australia/Melbourne'

const session = (id: number, start: string, extra: Partial<PlanSession> = {}): PlanSession => ({
  id, name: 'BUILD | Flow | All Levels', category: 'BUILD', level: 'All Levels', teacher: 'T',
  starts_at: start, ends_at: new Date(Date.parse(start) + 45 * 60_000).toISOString(),
  duration_minutes: 45, capacity: 10, remaining: 5, waitlist_full: false, is_cancelled: false,
  link: `https://momence.com/s/${id}`, ...extra,
})

const simon = { id: 1, name: 'Simon', calendarConnected: true }
const amanda = { id: 2, name: 'Amanda', calendarConnected: true }
const people = [simon, amanda]

const booking = (user_id: number, start: string): PlanBlock =>
  ({ user_id, starts_at: start, ends_at: new Date(Date.parse(start) + 45 * 60_000).toISOString(), is_booking: true })
const yes = (user_id: number, session_id: number): PlanVote => ({ user_id, session_id, vote: 'yes' })

// Melbourne is UTC+11 in summer. Weeks: next = Mon 4 Jan, target (from Mon 28 Dec) = Mon 11 Jan.
const NEXT = { week: '2027-01-04', start: new Date('2027-01-03T13:00:00Z'), end: new Date('2027-01-10T13:00:00Z') }
const TARGET = { week: '2027-01-11', start: new Date('2027-01-10T13:00:00Z'), end: new Date('2027-01-17T13:00:00Z') }

function plan(week: typeof NEXT, now: Date, sessions: PlanSession[], blocks: PlanBlock[] = [], votes: PlanVote[] = []) {
  return {
    week: week.week,
    ...planWeek({
      sessions, people, blocks, votes, now, expectedPeople: 2, weekStart: week.start, weekEnd: week.end,
    }),
  }
}

function run(now: Date, opts: {
  target?: PlanSession[]; next?: PlanSession[]; blocks?: PlanBlock[]; votes?: PlanVote[]
  agreedAt?: Map<number, string>; who?: typeof people
} = {}) {
  const { blocks = [], votes = [] } = opts
  const target = plan(TARGET, now, opts.target ?? [], blocks, votes)
  const next = plan(NEXT, now, opts.next ?? [], blocks, votes)
  return scheduledNudges({
    now, tz, people: opts.who ?? people, target, next,
    upcoming: [...next.sessions, ...target.sessions],
    agreedAt: opts.agreedAt ?? new Map(),
  })
}

const MON_0830 = new Date('2026-12-27T21:30:00Z') // Mon 28 Dec, 8:30 am
const MON_0015 = new Date('2026-12-27T13:15:00Z') // Mon 28 Dec, 12:15 am
const THU_0900 = new Date('2026-12-30T22:00:00Z') // Thu 31 Dec, 9:00 am

describe('scheduledNudges', () => {
  it('sends the weekly plan nudge in the morning, counting classes you can both make', () => {
    const nudges = run(MON_0830, {
      target: [session(1, '2027-01-11T20:00:00Z'), session(2, '2027-01-12T20:00:00Z', { remaining: 1 })],
    })
    const weekly = nudges.filter(n => n.key === 'plan:2027-01-11')
    expect(weekly.map(n => n.userId)).toEqual([1, 2])
    expect(weekly[0].title).toBe('Time to plan the week of 11 Jan')
    expect(weekly[0].body).toMatch(/^1 class you can both make/)
    expect(weekly[0].url).toBe('/?week=2027-01-11')
  })

  it('holds the weekly nudge until morning', () => {
    expect(run(MON_0015, { target: [session(1, '2027-01-11T20:00:00Z')] })).toEqual([])
  })

  it('skips the weekly nudge for someone already fully booked that week', () => {
    const nudges = run(MON_0830, {
      blocks: [booking(2, '2027-01-11T20:00:00Z'), booking(2, '2027-01-13T20:00:00Z')],
    })
    expect(nudges.filter(n => n.key.startsWith('plan:')).map(n => n.userId)).toEqual([1])
  })

  it('warns from Thursday about a short coming week, mentioning an agreed class', () => {
    const nudges = run(THU_0900, {
      next: [session(5, '2027-01-05T20:00:00Z')],
      blocks: [booking(1, '2027-01-04T20:00:00Z'), booking(1, '2027-01-06T20:00:00Z')],
      votes: [yes(1, 5), yes(2, 5)],
    })
    const short = nudges.filter(n => n.key === 'short:2027-01-04')
    expect(short.map(n => n.userId)).toEqual([2]) // Simon has his two
    expect(short[0].title).toBe('0 of 2 booked for the week of 4 Jan')
    expect(short[0].body).toMatch(/^You agreed on BUILD Wed 6 Jan, 7:00 am/)
    // Not before Thursday
    expect(run(MON_0830, { next: [] }).some(n => n.key.startsWith('short:'))).toBe(false)
  })

  it('does not warn someone whose calendar is not connected', () => {
    const nudges = run(THU_0900, { who: [simon, { ...amanda, calendarConnected: false }] })
    expect(nudges.filter(n => n.key.startsWith('short:')).map(n => n.userId)).toEqual([1])
  })

  it('warns whoever is still to book an agreed class that is filling up', () => {
    const nudges = run(MON_0015, {
      next: [session(7, '2027-01-05T20:00:00Z', { remaining: 2 })],
      blocks: [booking(1, '2027-01-05T20:00:00Z')],
      votes: [yes(1, 7), yes(2, 7)],
    })
    expect(nudges).toHaveLength(1)
    expect(nudges[0]).toMatchObject({ userId: 2, key: 'filling:7', body: 'Only 2 spots left. Book it on Momence.' })
  })

  it('says when there are not enough spots left for you both', () => {
    const nudges = run(MON_0015, {
      next: [session(7, '2027-01-05T20:00:00Z', { remaining: 1 })],
      votes: [yes(1, 7), yes(2, 7)],
    })
    expect(nudges.map(n => n.body)).toEqual([
      'Only 1 spot left, not enough for you both. Book it on Momence.',
      'Only 1 spot left, not enough for you both. Book it on Momence.',
    ])
  })

  it('reminds about an agreed class still not booked a day later', () => {
    const opts = { next: [session(7, '2027-01-05T20:00:00Z')], votes: [yes(1, 7), yes(2, 7)] }
    const dayAgo = new Map([[7, new Date(MON_0015.getTime() - 25 * 3600_000).toISOString()]])
    const justNow = new Map([[7, new Date(MON_0015.getTime() - 2 * 3600_000).toISOString()]])
    expect(run(MON_0015, { ...opts, agreedAt: dayAgo }).map(n => n.key)).toEqual(['remind:7', 'remind:7'])
    expect(run(MON_0015, { ...opts, agreedAt: justNow })).toEqual([])
  })
})

describe('voteNudges', () => {
  const now = MON_0830
  const planned = (votes: PlanVote[], blocks: PlanBlock[] = []) =>
    plan(NEXT, now, [session(9, '2027-01-05T20:00:00Z')], blocks, votes).sessions[0]

  it('asks the partner when someone likes a class they have not voted on', () => {
    const nudges = voteNudges({ tz, people, voterId: 2, session: planned([yes(2, 9)]) })
    expect(nudges).toEqual([expect.objectContaining({
      userId: 1, key: 'partner:2:9', title: 'Amanda likes BUILD Wed 6 Jan, 7:00 am', url: '/?week=2027-01-04',
    })])
  })

  it('tells the partner when you both said yes', () => {
    const nudges = voteNudges({ tz, people, voterId: 1, session: planned([yes(1, 9), yes(2, 9)]) })
    expect(nudges).toEqual([expect.objectContaining({ userId: 2, key: 'agreed:9', title: 'You both said yes' })])
  })

  it('stays quiet for maybes, and when the partner already voted or is busy', () => {
    const maybe: PlanVote = { user_id: 2, session_id: 9, vote: 'maybe' }
    const busy: PlanBlock = { ...booking(1, '2027-01-05T20:00:00Z'), is_booking: false }
    expect(voteNudges({ tz, people, voterId: 2, session: planned([maybe]) })).toEqual([])
    expect(voteNudges({ tz, people, voterId: 2, session: planned([yes(2, 9), { ...maybe, user_id: 1 }]) })).toEqual([])
    expect(voteNudges({ tz, people, voterId: 2, session: planned([yes(2, 9)], [busy]) })).toEqual([])
  })
})
