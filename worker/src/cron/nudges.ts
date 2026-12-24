import { eq } from 'drizzle-orm'
import type { Env } from '../types'
import { getDb } from '../db/client'
import { pushSubscriptions, sessions } from '../db/schema'
import { loadPlan } from '../lib/planData'
import { scheduledNudges, voteNudges as decideVoteNudges, type Nudge } from '../lib/nudges'
import { sendOnce } from '../lib/push'
import { recordStatus } from '../lib/status'
import { addDays, localDate, mondayOf, targetWeekStart, weekBounds } from '../lib/time'
import { HORIZON_DAYS } from './syncSchedule'
import type { Db } from '../db/client'

const DAY_MS = 86_400_000

async function deliver(env: Env, db: Db, nudges: Nudge[]): Promise<number> {
  let sent = 0
  for (const { userId, key, ...message } of nudges) {
    if (await sendOnce(env, db, userId, key, message)) sent++
  }
  return sent
}

const asPeople = (rows: { id: number; name: string; ical_url: string | null }[]) =>
  rows.map(u => ({ id: u.id, name: u.name, calendarConnected: !!u.ical_url }))

/** The 3-hourly check, run after the schedule and calendars have been refreshed. */
export async function runNudges(env: Env): Promise<void> {
  const db = getDb(env)
  const anyDevices = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).limit(1)
  if (anyDevices.length === 0) return

  const tz = env.STUDIO_TZ
  const now = new Date()
  const targetWeek = targetWeekStart(now, tz)
  const nextWeek = addDays(mondayOf(localDate(now, tz)), 7)
  const t = weekBounds(targetWeek, tz)
  const n = weekBounds(nextWeek, tz)

  const [target, next, upcoming] = await Promise.all([
    loadPlan(env, db, t.start, t.end, now),
    loadPlan(env, db, n.start, n.end, now),
    loadPlan(env, db, now, new Date(now.getTime() + HORIZON_DAYS * DAY_MS), now),
  ])

  // When each class was agreed: the latest 👍 on it.
  const agreedAt = new Map<number, string>()
  for (const v of upcoming.votes) {
    if (v.vote !== 'yes') continue
    const prev = agreedAt.get(v.session_id)
    if (!prev || v.updated_at > prev) agreedAt.set(v.session_id, v.updated_at)
  }

  const nudges = scheduledNudges({
    now,
    tz,
    people: asPeople(upcoming.people),
    target: { week: targetWeek, ...target.plan },
    next: { week: nextWeek, ...next.plan },
    upcoming: upcoming.plan.sessions,
    agreedAt,
  })
  const sent = await deliver(env, db, nudges)
  await recordStatus(db, 'nudges', true, `${sent} sent`)
}

/** Right after someone votes: tell the others (partner voted / you both said yes). */
export async function voteNudges(env: Env, sessionId: number, voterId: number): Promise<void> {
  const db = getDb(env)
  const [session] = await db.select().from(sessions).where(eq(sessions.id, sessionId))
  if (!session) return
  const tz = env.STUDIO_TZ
  const { start, end } = weekBounds(mondayOf(localDate(session.starts_at, tz)), tz)
  const { plan, people } = await loadPlan(env, db, start, end, new Date())
  const planned = plan.sessions.find(s => s.id === sessionId)
  if (!planned) return
  await deliver(env, db, decideVoteNudges({ tz, people: asPeople(people), voterId, session: planned }))
}
