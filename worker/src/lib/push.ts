import { buildPushPayload, type PushSubscription as WebPushSubscription } from '@block65/webcrypto-web-push'
import { and, eq } from 'drizzle-orm'
import type { Env } from '../types'
import type { Db } from '../db/client'
import { notificationsSent, pushSubscriptions } from '../db/schema'

export type PushMessage = {
  title: string
  body: string
  /** Where tapping the notification goes, within the app. */
  url: string
  /** Notifications with the same tag replace each other instead of piling up. */
  tag: string
}

type Subscription = typeof pushSubscriptions.$inferSelect

/** Send to every device a person has turned notifications on for. Returns how many accepted it. */
export async function sendToUser(env: Env, db: Db, userId: number, message: PushMessage): Promise<number> {
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.user_id, userId))
  return sendToSubscriptions(env, db, subs, message)
}

async function sendToSubscriptions(env: Env, db: Db, subs: Subscription[], message: PushMessage) {
  const vapid = {
    subject: `mailto:${env.ADMIN_EMAIL}`,
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
  }
  let delivered = 0
  for (const sub of subs) {
    const subscription: WebPushSubscription = {
      endpoint: sub.endpoint,
      expirationTime: null,
      keys: { p256dh: sub.p256dh, auth: sub.auth },
    }
    try {
      const payload = await buildPushPayload({ data: message, options: { ttl: 12 * 60 * 60 } }, subscription, vapid)
      const res = await fetch(sub.endpoint, payload)
      if (res.ok) {
        delivered++
      } else {
        console.error(`push to subscription ${sub.id} failed: HTTP ${res.status}`)
        // Gone: the browser dropped this subscription, so stop trying it.
        if (res.status === 404 || res.status === 410) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id))
        }
      }
    } catch (err) {
      console.error(`push to subscription ${sub.id} failed:`, err)
    }
  }
  return delivered
}

/**
 * Send a nudge at most once per person and key. The key is claimed first (insert-or-ignore),
 * so two overlapping runs can't both send it. People with no devices are skipped without
 * claiming, so turning notifications on later still gets them anything that's still relevant.
 * If no device accepts it, the claim is released so the next 3-hourly check can try again.
 */
export async function sendOnce(env: Env, db: Db, userId: number, key: string, message: PushMessage): Promise<boolean> {
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.user_id, userId))
  if (subs.length === 0) return false
  const claimed = await db.insert(notificationsSent)
    .values({ user_id: userId, key, sent_at: new Date().toISOString() })
    .onConflictDoNothing()
    .returning()
  if (claimed.length === 0) return false
  const delivered = await sendToSubscriptions(env, db, subs, message)
  if (delivered === 0) {
    await db.delete(notificationsSent)
      .where(and(eq(notificationsSent.user_id, userId), eq(notificationsSent.key, key)))
  }
  return delivered > 0
}
