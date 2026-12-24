import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import type { AppEnv } from '../types'
import { getDb } from '../db/client'
import { syncStatus, users } from '../db/schema'
import { syncCalendars, syncUserCalendar } from '../cron/syncCalendars'
import { syncSchedule } from '../cron/syncSchedule'

export const meRoutes = new Hono<AppEnv>()

async function settings(c: { env: AppEnv['Bindings'] }, id: number) {
  const db = getDb(c.env)
  const [u] = await db.select().from(users).where(eq(users.id, id))
  const jobs = await db.select().from(syncStatus)
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    // The address itself never leaves the worker.
    calendarConnected: !!u.ical_url,
    calendarSyncedAt: u.calendar_synced_at,
    calendarError: u.calendar_error,
    bookingPattern: u.booking_pattern,
    jobs,
  }
}

meRoutes.get('/me', async (c) => c.json(await settings(c, c.get('user').id)))

meRoutes.put('/me', async (c) => {
  const body = await c.req.json().catch(() => null) as
    { name?: string; icalUrl?: string | null; bookingPattern?: string } | null
  if (!body) return c.json({ error: 'invalid body' }, 400)

  const update: Partial<typeof users.$inferInsert> = {}
  if (typeof body.name === 'string' && body.name.trim()) update.name = body.name.trim().slice(0, 40)
  if (typeof body.bookingPattern === 'string' && body.bookingPattern.trim()) {
    update.booking_pattern = body.bookingPattern.trim().slice(0, 200)
  }
  if (body.icalUrl === null) {
    update.ical_url = null
  } else if (typeof body.icalUrl === 'string' && body.icalUrl.trim()) {
    let url: URL
    try { url = new URL(body.icalUrl.trim().replace(/^webcal:/, 'https:')) } catch {
      return c.json({ error: 'That doesn’t look like a web address' }, 400)
    }
    if (url.protocol !== 'https:') return c.json({ error: 'The address should start with https://' }, 400)
    update.ical_url = url.toString()
  }

  const db = getDb(c.env)
  const id = c.get('user').id
  if (Object.keys(update).length) await db.update(users).set(update).where(eq(users.id, id))

  // A new calendar address or booking pattern takes effect straight away.
  if (update.ical_url || update.booking_pattern) {
    const [u] = await db.select().from(users).where(eq(users.id, id))
    if (u.ical_url) await syncUserCalendar(c.env, db, u)
  }
  return c.json(await settings(c, id))
})

/** Refresh the schedule and everyone's calendars now, rather than waiting for the cron. */
meRoutes.post('/sync', async (c) => {
  const [schedule, calendars] = await Promise.allSettled([syncSchedule(c.env), syncCalendars(c.env)])
  return c.json({
    schedule: schedule.status === 'fulfilled' ? schedule.value : { error: String(schedule.reason) },
    calendars: calendars.status === 'fulfilled' ? calendars.value : { error: String(calendars.reason) },
  })
})
