# CLAUDE.md

## Project

momencal helps Simon and Amanda plan their pilates classes at Do Pilates Kensington (Melbourne),
which is booked through Momence. Each has a "two sessions a week" membership (quota resets Mondays)
and they like to attend together, booking roughly 1.5–2 weeks ahead.

The app checks the studio's schedule, cross-references both people's Google Calendars, and shows the
classes both can make for the week being planned, so they can vote (👍 / 🤷 / 👎) and agree.
**Booking stays manual**: the app links to each class on Momence.

### Roadmap
1. ✅ Planner: schedule sync, calendar sync, weekly plan view with voting (this milestone).
2. ✅ Push nudges (lib/nudges.ts): weekly "time to plan" (Monday from 7am), partner 👍'd a class,
   you both said yes, agreed class filling up (≤3 spots), agreed but unbooked a day later, and from
   Thursday a warning if next week is short of 2 bookings. The user chose no quiet hours; only the
   day-change nudges (weekly, short) wait for 7am.
3. Maybe later: preferences/filters (class types, teachers, time windows) — deliberately left out for now
   because they're beginners being encouraged to try other class types.
4. Maybe much later: booking via Momence's member API (see below) — undocumented, so human-in-the-loop only.

## Stack

Same as the user's other recent apps (rage2, 1gb): Cloudflare Workers + D1 + Drizzle + Hono for the API,
React + Chakra UI v2 + React Router + Axios for the SPA, esbuild for bundling, login-with.link for auth,
VAPID web push. Production: the SPA is on Vercel at https://momencal.requisite.link (requisite.link DNS is
at GoDaddy, so Workers custom domains can't be used), and `frontend/vercel.json` rewrites `/api/*` to the
worker at https://momencal.simonhildebrandt.workers.dev, so the browser sees one origin and there's no CORS.
The worker also serves the SPA itself via Workers static assets (`[assets]`, `run_worker_first = ["/api/*"]`),
which is what local dev uses and is a working fallback at the workers.dev URL.

```
worker/src/
  index.ts            routes + scheduled handler (cron every 3h: schedule then calendars)
  middleware/auth.ts  login-with.link JWT check + ALLOWED_EMAILS allow-list; creates user row on first sign-in
  routes/plan.ts      GET /api/plan?week=YYYY-MM-DD (a Monday), PUT /api/votes/:sessionId
  routes/me.ts        GET/PUT /api/me (name, iCal URL, booking pattern), POST /api/sync
  routes/push.ts      POST /api/push/subscribe, POST /api/push/test (to your own devices)
  cron/nudges.ts      runNudges (after each cron sync) + voteNudges (after a 👍, via waitUntil)
  cron/syncSchedule.ts   Momence → sessions table (42-day horizon), prunes vanished classes
  cron/syncCalendars.ts  each user's secret iCal feed → busy_blocks (titles not stored)
  lib/plan.ts         pure planning logic (availability, candidates, agreed, quota counts) — unit tested.
                      Only a direct clash makes someone busy; events within 15 min just set `tight`
                      (a warning). The studio is in their apartment building, so don't reintroduce a
                      travel buffer that rules classes out.
  lib/ical.ts         prefilter + ical.js expansion of recurring events — unit tested
  lib/time.ts         Melbourne-time date helpers, target week = Monday 8–14 days out — unit tested
  lib/momence.ts      Momence API client
  lib/planData.ts     loadPlan: DB → planWeek, shared by the plan route and the nudges
  lib/nudges.ts       pure rules: who gets which nudge — unit tested
  lib/push.ts         web push sending; sendOnce claims (user, key) in notifications_sent first
frontend/src/         PlanPage (main view), SettingsPage, LoginPage, components/SessionCard
```

## Momence API notes (undocumented; reverse-engineered from their embeddable schedule widget)

- Host id for Do Pilates Kensington: `65763`; studio time zone `Australia/Melbourne`.
- Public, no auth, CORS open:
  - `GET https://readonly-api.momence.com/host-plugins/host/65763/host-schedule` — host info, teachers, tags
  - `GET …/host-schedule/sessions?fromDate=ISO&toDate=ISO&pageSize=100&page=0` — classes (pageSize max 100).
    Fields used: id, sessionName ("BUILD | Flow with Control | All Levels"), teacher, startsAt, endsAt,
    durationMinutes, capacity, ticketsSold, remainingSpots.remaining, waitlistFull, isCancelled, link,
    semester/course (non-null = multi-week course; skipped).
  - `GET …/host-schedule/dates` — dates with classes (published ~5 weeks ahead)
- Authenticated (member) endpoints exist but are **not used**: OAuth via `api.momence.com/auth/token`
  (client `plugin-65763`, authorization_code/refresh_token), then Bearer on
  `…/host-schedule/user-info`, `…/session/{id}/booking-options`, `POST …/session/{id}/book`.

## Commands

```
npm install
npm run db:migrate          # apply migrations to local D1
npm run dev                 # build SPA once, then wrangler dev on :8787
npm run dev:frontend        # (second terminal) rebuild SPA on change
npm run dev:token -- you@example.com   # prints a local sign-in URL (email must be in ALLOWED_EMAILS)
npm test                    # worker unit tests (vitest)
npm run typecheck
npm run db:generate         # after editing worker/src/db/schema.ts
```

Trigger the cron locally with `curl "localhost:8787/cdn-cgi/handler/scheduled"` (needs `wrangler dev --test-scheduled`)
or use the "Refresh now" button / `POST /api/sync`.

## Gotchas

- `wrangler.toml` is gitignored (holds the real D1 id); `example.wrangler.toml` is the committed template.
  Secrets live in `.dev.vars` locally / `wrangler secret put` in production.
- D1 limits bound parameters per statement (100): insert in small chunks, avoid big `IN (…)` lists.
- Workers free plan allows 10 ms CPU per invocation; iCal parsing is the heavy part, hence `prefilter`.
  `Date.now()` doesn't advance during CPU work on Workers, so measure CPU via the invocation log's
  `cpuTimeMs` (Workers Logs) or the Metrics tab, not in code. Simon's feed is ~2.6 MB and a
  `POST /api/sync` measured 286 ms CPU (Dec 2026), well over the free 10 ms, yet it completed. The user
  chose to stay on the free plan and watch for failures; Workers Paid (US$5/mo) is the fix if syncs
  start dying. A CPU-killed run never records sync_status, so the symptom is a stale "last updated" time.
- `node-ical` doesn't run on Workers; we use `ical.js` (pure JS). VTIMEZONEs from the feed are registered
  so `toJSDate()` is right regardless of the runtime's zone (tests also pass with `TZ=UTC`).
- Web push needs `@block65/webcrypto-web-push` 2.x: 1.x sends the legacy `aesgcm` encoding, which Apple
  rejects (1gb still uses 1.x). 2.x also refuses non-https endpoints, so a local http receiver can't be
  used to test sends.
- Locally, fire the cron with `curl "localhost:8787/cdn-cgi/handler/scheduled"` (with `--test-scheduled`);
  `/__scheduled` is swallowed by the SPA asset fallback.
- drizzle-kit is pinned to 0.31.10; 0.31.11 refused to run with drizzle-orm 0.45.
- Headless Chrome screenshots: windows narrower than ~500px get laid out at 500 and cropped.
- The deploy script publishes to Cloudflare. Don't run it unless the user asks.
