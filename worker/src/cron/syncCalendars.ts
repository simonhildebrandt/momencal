import { eq, isNotNull } from 'drizzle-orm'
import type { Env } from '../types'
import { getDb, type Db } from '../db/client'
import { busyBlocks, users } from '../db/schema'
import { busyEvents, matchesPattern } from '../lib/ical'
import { recordStatus } from '../lib/status'
import { addDays, localDate, zonedToUtc } from '../lib/time'
import { HORIZON_DAYS } from './syncSchedule'

type User = typeof users.$inferSelect

export async function syncCalendars(env: Env): Promise<{ synced: number; failed: number }> {
  const db = getDb(env)
  const people = await db.select().from(users).where(isNotNull(users.ical_url))
  let synced = 0
  let failed = 0
  for (const user of people) {
    const ok = await syncUserCalendar(env, db, user)
    ok ? synced++ : failed++
  }
  await recordStatus(db, 'calendars', failed === 0, `${synced} synced, ${failed} failed`)
  return { synced, failed }
}

export async function syncUserCalendar(env: Env, db: Db, user: User): Promise<boolean> {
  const tz = env.STUDIO_TZ
  const today = localDate(new Date(), tz)
  const from = zonedToUtc(today, tz)
  const to = zonedToUtc(addDays(today, HORIZON_DAYS), tz)
  const now = new Date().toISOString()

  try {
    if (!user.ical_url) throw new Error('No calendar address set')
    const res = await fetch(user.ical_url, { headers: { Accept: 'text/calendar' } })
    if (!res.ok) throw new Error(`Calendar fetch failed: HTTP ${res.status}`)
    const ics = await res.text()
    if (!ics.includes('BEGIN:VCALENDAR')) throw new Error('That address did not return a calendar')

    const started = Date.now()
    const events = busyEvents(ics, from, to)
    console.log(`calendar ${user.id}: ${ics.length} bytes → ${events.length} events in ${Date.now() - started}ms`)

    const rows = events.map(e => ({
      user_id: user.id,
      starts_at: e.start.toISOString(),
      ends_at: e.end.toISOString(),
      is_booking: matchesPattern(e, user.booking_pattern),
    }))

    // Replace this person's blocks in one batch (D1 runs a batch as a transaction).
    const inserts = []
    for (let i = 0; i < rows.length; i += 20) {
      inserts.push(db.insert(busyBlocks).values(rows.slice(i, i + 20)))
    }
    await db.batch([
      db.delete(busyBlocks).where(eq(busyBlocks.user_id, user.id)),
      ...inserts,
      db.update(users).set({ calendar_synced_at: now, calendar_error: null }).where(eq(users.id, user.id)),
    ])
    return true
  } catch (err) {
    const message = String((err as Error).message ?? err)
    console.error(`calendar ${user.id} failed: ${message}`)
    await db.update(users).set({ calendar_error: message }).where(eq(users.id, user.id))
    return false
  }
}
