import { and, gte, inArray, lt } from 'drizzle-orm'
import type { Env } from '../types'
import { getDb } from '../db/client'
import { sessions } from '../db/schema'
import { fetchSessions } from '../lib/momence'
import { recordStatus } from '../lib/status'
import { addDays, localDate, zonedToUtc } from '../lib/time'

/** How far ahead we look. Momence publishes roughly five weeks out. */
export const HORIZON_DAYS = 42

export async function syncSchedule(env: Env): Promise<{ fetched: number }> {
  const db = getDb(env)
  const tz = env.STUDIO_TZ
  const today = localDate(new Date(), tz)
  const from = zonedToUtc(today, tz)
  const to = zonedToUtc(addDays(today, HORIZON_DAYS), tz)

  try {
    const fetched = await fetchSessions(env.MOMENCE_HOST_ID, from, to)
    const now = new Date().toISOString()

    const upserts = fetched.map(s => {
      const { id, ...rest } = s
      return db.insert(sessions)
        .values({ ...s, first_seen_at: now, updated_at: now })
        .onConflictDoUpdate({ target: sessions.id, set: { ...rest, updated_at: now } })
    })

    // D1 caps bound parameters per statement, so it's one statement per row, sent in batches.
    for (let i = 0; i < upserts.length; i += 50) {
      const chunk = upserts.slice(i, i + 50)
      await db.batch(chunk as [typeof chunk[number], ...typeof chunk])
    }

    // Classes that vanished from the published window were deleted at Momence's end.
    // Skip pruning on an empty response, which is more likely an API hiccup.
    if (fetched.length) {
      const seen = new Set(fetched.map(s => s.id))
      const existing = await db.select({ id: sessions.id }).from(sessions).where(and(
        gte(sessions.starts_at, from.toISOString()),
        lt(sessions.starts_at, to.toISOString()),
      ))
      const gone = existing.map(r => r.id).filter(id => !seen.has(id))
      for (let i = 0; i < gone.length; i += 90) {
        await db.delete(sessions).where(inArray(sessions.id, gone.slice(i, i + 90)))
      }
    }

    await recordStatus(db, 'schedule', true, `${fetched.length} classes from ${today}`)
    return { fetched: fetched.length }
  } catch (err) {
    await recordStatus(db, 'schedule', false, String((err as Error).message ?? err))
    throw err
  }
}
