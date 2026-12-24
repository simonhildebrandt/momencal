import { Hono } from 'hono'
import { and, eq, max, min } from 'drizzle-orm'
import type { AppEnv } from '../types'
import { getDb } from '../db/client'
import { sessions, syncStatus, votes } from '../db/schema'
import type { Vote } from '../lib/plan'
import { loadPlan } from '../lib/planData'
import { voteNudges } from '../cron/nudges'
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

  const [{ plan, people, expectedPeople }, published, status] = await Promise.all([
    loadPlan(c.env, db, start, end, now),
    db.select({ first: min(sessions.starts_at), last: max(sessions.starts_at) }).from(sessions),
    db.select().from(syncStatus),
  ])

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
    // Tell the other person (partner voted / you both said yes) without holding up the response.
    c.executionCtx.waitUntil(voteNudges(c.env, sessionId, user.id)
      .catch(err => console.error('vote nudges failed', err)))
  }
  return c.json({ ok: true })
})
