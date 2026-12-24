import { and, asc, eq, gte, lt } from 'drizzle-orm'
import type { Env } from '../types'
import type { Db } from '../db/client'
import { busyBlocks, sessions, users, votes } from '../db/schema'
import { planWeek } from './plan'
import { allowedEmails } from '../middleware/auth'

const DAY_MS = 86_400_000

/**
 * Load everything planWeek needs for classes starting in [start, end) and plan them.
 * Used by the plan page and by the notification checks, so both see the same answer.
 */
export async function loadPlan(env: Env, db: Db, start: Date, end: Date, now: Date) {
  const inRange = and(gte(sessions.starts_at, start.toISOString()), lt(sessions.starts_at, end.toISOString()))
  const [rangeSessions, people, blocks, rangeVotes] = await Promise.all([
    db.select().from(sessions).where(inRange).orderBy(asc(sessions.starts_at)),
    db.select().from(users).orderBy(asc(users.id)),
    // Blocks that could touch the range, with a day's margin for the "tight" check.
    db.select().from(busyBlocks).where(and(
      gte(busyBlocks.ends_at, new Date(start.getTime() - DAY_MS).toISOString()),
      lt(busyBlocks.starts_at, new Date(end.getTime() + DAY_MS).toISOString()),
    )),
    db.select({ user_id: votes.user_id, session_id: votes.session_id, vote: votes.vote, updated_at: votes.updated_at })
      .from(votes).innerJoin(sessions, eq(sessions.id, votes.session_id)).where(inRange),
  ])

  const expectedPeople = Math.max(allowedEmails(env.ALLOWED_EMAILS).size, people.length)
  const plan = planWeek({
    sessions: rangeSessions,
    people: people.map(p => ({ id: p.id, name: p.name })),
    blocks,
    votes: rangeVotes,
    weekStart: start,
    weekEnd: end,
    now,
    expectedPeople,
  })
  return { plan, people, votes: rangeVotes, expectedPeople }
}
