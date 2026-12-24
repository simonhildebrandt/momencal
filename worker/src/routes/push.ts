import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import type { AppEnv } from '../types'
import { getDb } from '../db/client'
import { pushSubscriptions } from '../db/schema'
import { sendToUser } from '../lib/push'

export const pushRoutes = new Hono<AppEnv>()

pushRoutes.post('/subscribe', async (c) => {
  const body = await c.req.json().catch(() => null)
  const endpoint = body?.endpoint
  const p256dh = body?.keys?.p256dh
  const auth = body?.keys?.auth
  if (typeof endpoint !== 'string' || typeof p256dh !== 'string' || typeof auth !== 'string') {
    return c.json({ error: 'invalid subscription' }, 400)
  }

  const db = getDb(c.env)
  const user_id = c.get('user').id
  const [existing] = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint))
  if (existing) {
    await db.update(pushSubscriptions).set({ p256dh, auth, user_id }).where(eq(pushSubscriptions.endpoint, endpoint))
  } else {
    await db.insert(pushSubscriptions).values({ endpoint, p256dh, auth, user_id, created_at: new Date().toISOString() })
  }
  return c.json({ ok: true })
})

// A test notification to all of your own devices, from the settings page.
pushRoutes.post('/test', async (c) => {
  const delivered = await sendToUser(c.env, getDb(c.env), c.get('user').id, {
    title: 'momencal',
    body: 'Notifications are working on this device.',
    url: '/settings',
    tag: 'test',
  })
  return c.json({ delivered })
})
