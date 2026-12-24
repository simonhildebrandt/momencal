import { Hono } from 'hono'
import { and, asc, eq, gte, lt, max, min } from 'drizzle-orm'
import type { AppEnv } from '../types'
import { getDb } from '../db/client'
import { busyBlocks, sessions, syncStatus, users, votes } from '../db/schema'
import { planWeek, type Vote } from '../lib/plan'
import { allowedEmails } from '../middleware/auth'
import { addDays, dayOfWeek, localDate, targetWeekStart, weekBounds } from '../lib/time'

export const planRoutes = new Hono<AppEnv>()

const isMonday = (s: string | undefined): s is string =>
  !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && dayOfWeek(s) === 1

planRoutes.get('/plan', async (c) => {
  const tz = c.env.STUDIO_TZ
  const now = new Date()
  const me = c.get('user')
  const target = targetWeekStart(now, tz)
  const requested = c.req.query('week')
  const week = isMonday(requested) ? requested : target
  const { start, end } = weekBounds(week, tz)
  const db = getDb(c.env)

  const [weekSessions, people, published, status] = await Promise.all([
    db.select().from(sessions)
      .where(and(gte(sessions.starts_at, start.toISOString()), lt(sessions.starts_at, end.toISOString())))
      .orderBy(asc(sessions.starts_at)),
    db.select().from(users).orderBy(asc(users.id)),
    db.select({ first: min(sessions.starts_at), last: max(sessions.starts_at) }).from(sessions),
    db.select().from(syncStatus),
  ])

  const inWeek = and(gte(sessions.starts_at, start.toISOString()), lt(sessions.starts_at, end.toISOString()))
  const [blocks, weekVotes] = await Promise.all([
    // Blocks that could touch this week, with a day's margin for the "tight" check.
    db.select().from(busyBlocks).where(and(
      gte(busyBlocks.ends_at, new Date(start.getTime() - 86_400_000).toISOString()),
      lt(busyBlocks.starts_at, new Date(end.getTime() + 86_400_000).toISOString()),
    )),
    db.select({ user_id: votes.user_id, session_id: votes.session_id, vote: votes.vote })
      .from(votes).innerJoin(sessions, eq(sessions.id, votes.session_id)).where(inWeek),
  ])

  const expectedPeople = Math.max(allowedEmails(c.env.ALLOWED_EMAILS).size, people.length)
  const plan = planWeek({
    sessions: weekSessions,
    people: people.map(p => ({ id: p.id, name: p.name })),
    blocks,
    votes: weekVotes,
    weekStart: start,
    weekEnd: end,
    now,
    expectedPeople,
  })

  const firstPublished = published[0]?.first ? localDate(published[0].first, tz) : null
  const lastPublished = published[0]?.last ? localDate(published[0].last, tz) : null

  return c.json({
    week: {
      start: week,
      end: addDays(week, 6),
      target,
      prev: addDays(week, -7),
      next: addDays(week, 7),
      publishedFrom: firstPublished,
      publishedTo: lastPublished,
    },
    timeZone: tz,
    me: me.id,
    expectedPeople,
    people: plan.people.map(p => {
      const row = people.find(u => u.id === p.id)!
      return {
        ...p,
        calendarConnected: !!row.ical_url,
        calendarSyncedAt: row.calendar_synced_at,
        calendarOk: !row.calendar_error,
      }
    }),
    sessions: plan.sessions,
    scheduleSyncedAt: status.find(s => s.job === 'schedule')?.ran_at ?? null,
  })
})

planRoutes.put('/votes/:sessionId', async (c) => {
  const sessionId = Number(c.req.param('sessionId'))
  const body = await c.req.json().catch(() => null) as { vote?: Vote | null } | null
  const vote = body?.vote ?? null
  if (!Number.isInteger(sessionId) || (vote !== null && !['yes', 'maybe', 'no'].includes(vote))) {
    return c.json({ error: 'invalid vote' }, 400)
  }

  const db = getDb(c.env)
  const user = c.get('user')
  const key = and(eq(votes.user_id, user.id), eq(votes.session_id, sessionId))
  if (vote === null) {
    await db.delete(votes).where(key)
  } else {
    const row = { user_id: user.id, session_id: sessionId, vote, updated_at: new Date().toISOString() }
    await db.insert(votes).values(row)
      .onConflictDoUpdate({ target: [votes.user_id, votes.session_id], set: { vote, updated_at: row.updated_at } })
  }
  return c.json({ ok: true })
})
