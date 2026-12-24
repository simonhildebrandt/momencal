import { createMiddleware } from 'hono/factory'
import { jwtVerify } from 'jose'
import { eq } from 'drizzle-orm'
import type { AppEnv } from '../types'
import { getDb } from '../db/client'
import { users } from '../db/schema'

export function allowedEmails(raw: string | undefined): Set<string> {
  return new Set((raw ?? '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean))
}

/**
 * Verifies the login-with.link JWT, then admits only the people listed in
 * ALLOWED_EMAILS (login-with.link will vouch for any working email address).
 * Creates the user's row on first sign-in.
 */
export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return c.json({ error: 'Unauthorized' }, 401)

  let email: string
  try {
    const secret = new TextEncoder().encode(c.env.LOGIN_WITH_LINK_SECRET)
    const { payload } = await jwtVerify(token, secret)
    if (typeof payload.email !== 'string') throw new Error('no email')
    email = payload.email.trim().toLowerCase()
  } catch {
    return c.json({ error: 'Invalid token' }, 401)
  }

  if (!allowedEmails(c.env.ALLOWED_EMAILS).has(email)) {
    return c.json({ error: 'This app is private' }, 403)
  }

  const db = getDb(c.env)
  let [user] = await db.select().from(users).where(eq(users.email, email))
  if (!user) {
    const name = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase())
    ;[user] = await db.insert(users)
      .values({ email, name, created_at: new Date().toISOString() })
      .onConflictDoNothing()
      .returning()
    if (!user) [user] = await db.select().from(users).where(eq(users.email, email))
  }

  c.set('user', { id: user.id, email: user.email, name: user.name })
  await next()
})
