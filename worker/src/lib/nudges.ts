// Pure rules for push notifications: given plans and the time, decide who to nudge about what.
// Sending (and making sure each nudge goes out only once) lives in cron/nudges.ts + lib/push.ts.

import type { PersonWeek, SessionPlan } from './plan'
import type { PushMessage } from './push'
import { localDate, localHour, mondayOf } from './time'

export type Nudge = PushMessage & {
  userId: number
  /** Once-only key: each person gets a given nudge at most once. */
  key: string
}

/** Nudges triggered by a new day (not by anything changing) wait until this hour, Melbourne time. */
export const MORNING_HOUR = 7
/** An agreed class with this many spots or fewer left is "filling up". */
export const FILLING_SPOTS = 3
/** Remind about an agreed but unbooked class this long after you agreed. */
export const REMIND_AFTER_MS = 24 * 60 * 60 * 1000
/** Warn about being short of bookings from this many days before the week starts (Thursday). */
export const SHORT_DAYS_AHEAD = 4

export function classLabel(s: Pick<SessionPlan, 'category' | 'starts_at'>, tz: string): string {
  const p: Record<string, string> = {}
  const fmt = new Intl.DateTimeFormat('en-AU', {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
  })
  for (const { type, value } of fmt.formatToParts(new Date(s.starts_at))) p[type] = value
  // "BUILD Wed 6 Jan, 7:00 am"
  return `${s.category} ${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute} ${p.dayPeriod.toLowerCase()}`
}

export function weekLabel(monday: string): string {
  return new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', day: 'numeric', month: 'short' })
    .format(new Date(`${monday}T00:00:00Z`))
}

const weekUrl = (monday: string) => `/?week=${monday}`
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 'es'}`

interface Person { id: number; name: string; calendarConnected: boolean }
interface WeekPlan { week: string; sessions: SessionPlan[]; people: PersonWeek[] }

/** Unbooked people who could still book this class. */
const stillToBook = (s: SessionPlan, people: Person[]) =>
  people.filter(p => s.people[p.id]?.availability === 'free')

const openAgreed = (s: SessionPlan) => s.agreed && !s.allBooked && !s.isPast && !s.is_cancelled

/** Nudges for the 3-hourly check. */
export function scheduledNudges(args: {
  now: Date
  tz: string
  people: Person[]
  /** The week being planned (8–14 days out). */
  target: WeekPlan
  /** The week starting next Monday. */
  next: WeekPlan
  /** Every class from now to the end of the schedule. */
  upcoming: SessionPlan[]
  /** When each agreed class was agreed: the time of the last 👍. */
  agreedAt: Map<number, string>
}): Nudge[] {
  const { now, tz, people } = args
  const nudges: Nudge[] = []
  const morning = localHour(now, tz) >= MORNING_HOUR
  const today = localDate(now, tz)

  // Weekly "time to plan", once a new week becomes the one to plan.
  if (morning) {
    const options = args.target.sessions.filter(s => s.candidate && !s.allBooked).length
    const together = people.length > 1
    for (const p of people) {
      const me = args.target.people.find(x => x.id === p.id)
      if (me && me.bookings >= me.quota) continue
      nudges.push({
        userId: p.id,
        key: `plan:${args.target.week}`,
        tag: 'plan',
        title: `Time to plan the week of ${weekLabel(args.target.week)}`,
        body: options === 0
          ? 'No classes fit everyone’s calendars that week. Have a look at all classes.'
          : `${plural(options, 'class')} you can ${together ? 'both ' : ''}make. Vote on the ones you like.`,
        url: weekUrl(args.target.week),
      })
    }
  }

  // Short of bookings for the coming week, from Thursday.
  const daysToNext = (Date.parse(args.next.week) - Date.parse(today)) / 86_400_000
  if (morning && daysToNext <= SHORT_DAYS_AHEAD) {
    for (const p of people) {
      if (!p.calendarConnected) continue // we can't see their bookings
      const me = args.next.people.find(x => x.id === p.id)
      if (!me || me.bookings >= me.quota) continue
      const agreed = args.next.sessions.filter(s => openAgreed(s) && s.people[p.id]?.availability === 'free')
      nudges.push({
        userId: p.id,
        key: `short:${args.next.week}`,
        tag: 'short',
        title: `${me.bookings} of ${me.quota} booked for the week of ${weekLabel(args.next.week)}`,
        body: agreed.length > 0
          ? `You agreed on ${classLabel(agreed[0], tz)}${agreed.length > 1 ? ` and ${agreed.length - 1} more` : ''}. Book on Momence.`
          : 'Find a class to use the rest of your sessions.',
        url: weekUrl(args.next.week),
      })
    }
  }

  for (const s of args.upcoming.filter(openAgreed)) {
    const label = classLabel(s, tz)
    const week = mondayOf(localDate(s.starts_at, tz))

    // An agreed class you haven't booked is filling up.
    if (s.remaining != null && s.remaining > 0 && s.remaining <= FILLING_SPOTS) {
      const notEnough = s.remaining < s.spotsNeeded
      for (const p of stillToBook(s, people)) {
        nudges.push({
          userId: p.id,
          key: `filling:${s.id}`,
          tag: `class-${s.id}`,
          title: `Filling up: ${label}`,
          body: `Only ${s.remaining} spot${s.remaining === 1 ? '' : 's'} left${notEnough ? ', not enough for you both' : ''}. Book it on Momence.`,
          url: weekUrl(week),
        })
      }
    }

    // Still not booked a day after you agreed.
    const agreedAt = args.agreedAt.get(s.id)
    if (agreedAt && now.getTime() - Date.parse(agreedAt) >= REMIND_AFTER_MS) {
      for (const p of stillToBook(s, people)) {
        nudges.push({
          userId: p.id,
          key: `remind:${s.id}`,
          tag: `class-${s.id}`,
          title: `Still to book: ${label}`,
          body: 'You both said yes. Book it on Momence before it fills up.',
          url: weekUrl(week),
        })
      }
    }
  }

  return nudges
}

/** Nudges right after someone votes on a class. */
export function voteNudges(args: {
  tz: string
  people: Person[]
  voterId: number
  session: SessionPlan
}): Nudge[] {
  const { tz, people, voterId, session: s } = args
  if (s.isPast || s.is_cancelled) return []
  const voter = people.find(p => p.id === voterId)
  if (!voter || s.people[voterId]?.vote !== 'yes') return []
  const label = classLabel(s, tz)
  const url = weekUrl(mondayOf(localDate(s.starts_at, tz)))
  const others = people.filter(p => p.id !== voterId)

  if (s.agreed) {
    if (s.allBooked) return []
    // The voter can see it in the app; tell the others, unless they're already booked.
    return stillToBook(s, others).map(p => ({
      userId: p.id,
      key: `agreed:${s.id}`,
      tag: `class-${s.id}`,
      title: 'You both said yes',
      body: `${label}. Book it on Momence.`,
      url,
    }))
  }

  // Ask the others about it, if they haven't voted on it and could make it.
  return others
    .filter(p => s.people[p.id]?.vote == null && s.people[p.id]?.availability !== 'busy')
    .map(p => ({
      userId: p.id,
      key: `partner:${voterId}:${s.id}`,
      tag: `partner-${voterId}`,
      title: `${voter.name} likes ${label}`,
      body: 'You in? Vote in momencal.',
      url,
    }))
}
