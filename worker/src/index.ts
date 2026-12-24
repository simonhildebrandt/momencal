import { Hono } from 'hono'
import type { AppEnv, Env } from './types'
import { planRoutes } from './routes/plan'
import { meRoutes } from './routes/me'
import { pushRoutes } from './routes/push'
import { syncSchedule } from './cron/syncSchedule'
import { syncCalendars } from './cron/syncCalendars'
import { runNudges } from './cron/nudges'
import { authMiddleware } from './middleware/auth'

// The SPA in frontend/public is served by Workers static assets (see wrangler.toml);
// only /api/* reaches this app.
const app = new Hono<AppEnv>()

app.get('/api/health', c => c.json({ ok: true }))
app.use('/api/*', authMiddleware)
app.route('/api', planRoutes)
app.route('/api', meRoutes)
app.route('/api/push', pushRoutes)
app.notFound(c => c.json({ error: 'Not found' }, 404))

export default {
  fetch: app.fetch,

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil((async () => {
      await syncSchedule(env).catch(err => console.error('schedule sync failed', err))
      await syncCalendars(env).catch(err => console.error('calendar sync failed', err))
      await runNudges(env).catch(err => console.error('nudges failed', err))
    })())
  },
}
