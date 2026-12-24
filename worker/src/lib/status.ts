import type { Db } from '../db/client'
import { syncStatus } from '../db/schema'

export async function recordStatus(db: Db, job: string, ok: boolean, detail: string) {
  const row = { job, ok, detail, ran_at: new Date().toISOString() }
  await db.insert(syncStatus).values(row).onConflictDoUpdate({ target: syncStatus.job, set: row })
}
