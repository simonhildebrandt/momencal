// Pure planning logic: given a week's classes, everyone's busy times and votes,
// work out who can make what and which classes you've agreed on.

export const WEEKLY_QUOTA = 2
/**
 * Something else in your calendar this close to a class gets a "tight" warning.
 * It never rules a class out: the studio is in our building, so back-to-back is often fine.
 */
export const TIGHT_GAP_MIN = 15

export type Vote = 'yes' | 'maybe' | 'no'
export type Availability = 'free' | 'busy' | 'booked'

export interface PlanSession {
  id: number
  name: string
  category: string
  level: string | null
  teacher: string | null
  starts_at: string
  ends_at: string
  duration_minutes: number
  capacity: number | null
  remaining: number | null
  waitlist_full: boolean
  is_cancelled: boolean
  link: string
}

export interface PlanPerson { id: number; name: string }
export interface PlanBlock { user_id: number; starts_at: string; ends_at: string; is_booking: boolean }
export interface PlanVote { user_id: number; session_id: number; vote: Vote }

export interface SessionPlan extends PlanSession {
  people: Record<number, { availability: Availability; tight: boolean; vote: Vote | null }>
  spotsNeeded: number
  enoughSpots: boolean
  isPast: boolean
  /** Running, everyone can make it, and there's room for everyone not already booked. */
  candidate: boolean
  /** Everyone (all expected people) voted yes. */
  agreed: boolean
  /** Everyone is booked in. */
  allBooked: boolean
}

export interface PersonWeek extends PlanPerson {
  bookings: number
  quota: number
}

const MIN = 60_000

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  return aStart < bEnd && aEnd > bStart
}

export function planWeek(args: {
  sessions: PlanSession[]
  people: PlanPerson[]
  blocks: PlanBlock[]
  votes: PlanVote[]
  weekStart: Date
  weekEnd: Date
  now: Date
  /**
   * How many people need to agree: everyone allowed in, not just those who've signed in,
   * so one person's vote can't count as agreement before the other has joined.
   */
  expectedPeople: number
}): { sessions: SessionPlan[]; people: PersonWeek[] } {
  const { people, blocks, votes, now } = args
  const everyoneHere = people.length > 0 && people.length >= args.expectedPeople
  const blocksByUser = new Map<number, { start: number; end: number; booking: boolean }[]>()
  for (const b of blocks) {
    const list = blocksByUser.get(b.user_id) ?? []
    list.push({ start: Date.parse(b.starts_at), end: Date.parse(b.ends_at), booking: b.is_booking })
    blocksByUser.set(b.user_id, list)
  }
  const voteOf = new Map(votes.map(v => [`${v.user_id}:${v.session_id}`, v.vote]))

  const sessions = args.sessions.map((s): SessionPlan => {
    const start = Date.parse(s.starts_at)
    const end = Date.parse(s.ends_at)
    const perPerson: SessionPlan['people'] = {}

    for (const p of people) {
      const mine = blocksByUser.get(p.id) ?? []
      // A pilates booking at this class's time means you're in it.
      const booked = mine.some(b => b.booking && overlaps(b.start, b.end, start, end))
      const others = mine.filter(b => !(b.booking && overlaps(b.start, b.end, start, end)))
      const busy = !booked && others.some(b => overlaps(b.start, b.end, start, end))
      const tight = !busy && others.some(b =>
        overlaps(b.start, b.end, start - TIGHT_GAP_MIN * MIN, end + TIGHT_GAP_MIN * MIN))
      perPerson[p.id] = {
        availability: booked ? 'booked' : busy ? 'busy' : 'free',
        tight,
        vote: voteOf.get(`${p.id}:${s.id}`) ?? null,
      }
    }

    const states = Object.values(perPerson)
    const spotsNeeded = states.filter(x => x.availability === 'free').length
    const enoughSpots = s.remaining == null || s.remaining >= spotsNeeded
    const isPast = start <= now.getTime()
    const everyoneCan = states.every(x => x.availability !== 'busy')
    return {
      ...s,
      people: perPerson,
      spotsNeeded,
      enoughSpots,
      isPast,
      candidate: !s.is_cancelled && !isPast && everyoneCan && enoughSpots,
      agreed: everyoneHere && states.every(x => x.vote === 'yes'),
      allBooked: everyoneHere && states.every(x => x.availability === 'booked'),
    }
  })

  const weekStart = args.weekStart.getTime()
  const weekEnd = args.weekEnd.getTime()
  const peopleWeek = people.map((p): PersonWeek => ({
    ...p,
    bookings: (blocksByUser.get(p.id) ?? [])
      .filter(b => b.booking && b.start >= weekStart && b.start < weekEnd).length,
    quota: WEEKLY_QUOTA,
  }))

  return { sessions, people: peopleWeek }
}
