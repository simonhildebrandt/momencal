# momencal

Plan pilates classes together. momencal watches a studio's [Momence](https://momence.com) schedule,
checks both your Google Calendars, and shows the classes you can both make in the week you're
planning (8–14 days ahead, Monday to Sunday). You each vote 👍 / 🤷 / 👎; the classes you both like
are pulled to the top with a link to book them on Momence.

## Setup

```sh
npm install
cp example.wrangler.toml wrangler.toml   # then set database_id (see below)
cp .dev.vars.example .dev.vars           # set ALLOWED_EMAILS etc.
npm run db:migrate
npm run dev                              # http://localhost:8787
npm run dev:token -- you@example.com     # open the printed link to sign in locally
```

Then in **Settings**, paste your Google Calendar's *Secret address in iCal format*.

## Deploying

The API runs on Cloudflare Workers; the SPA is hosted on Vercel at momencal.requisite.link, which proxies
`/api/*` to the worker (see `frontend/vercel.json`).

Worker (Cloudflare):

1. `npx wrangler d1 create momencal` and put the id in `wrangler.toml`.
2. `npm run db:migrate:remote`
3. Secrets: `npx wrangler secret put` for `LOGIN_WITH_LINK_SECRET`, `ALLOWED_EMAILS` (comma-separated),
   `VAPID_PRIVATE_KEY` and `ADMIN_EMAIL`.
4. Set `PUBLIC_ORIGIN` and `VAPID_PUBLIC_KEY` in `wrangler.toml`.
5. `npm run deploy` (also uploads the SPA to the worker, so set `LWL_KEY` and `VAPID_PUBLIC_KEY` in the
   environment if you want the workers.dev URL to be usable too).

Frontend (Vercel):

1. New project from the GitHub repo, root directory `frontend` (build settings come from `vercel.json`).
2. Environment variables: `LWL_KEY` (production login-with.link key) and `VAPID_PUBLIC_KEY`.
3. Add the domain `momencal.requisite.link` and create the CNAME Vercel asks for at GoDaddy.
4. Register `https://momencal.requisite.link` with login-with.link.

## How it works

- Every 3 hours the worker pulls ~6 weeks of classes from Momence's public schedule API and re-reads
  each person's calendar feed. Only busy times are kept, plus a flag for events that look like a pilates
  booking (title or location contains "pilates" by default; editable per person). These count toward each person's
  2-a-week quota.
- A class is an option when it isn't cancelled, it doesn't clash with anything in either calendar
  (all-day and "free" events don't count), and there are enough spots for whoever isn't booked yet.
  Something else within 15 minutes of a class only adds a "tight" warning: the studio is in our
  building, so back-to-back is usually fine.
