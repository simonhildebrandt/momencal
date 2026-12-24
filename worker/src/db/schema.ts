import { sqliteTable, text, integer, primaryKey, index } from 'drizzle-orm/sqlite-core'

// One row per Momence class occurrence, refreshed from the public read-only API.
export const sessions = sqliteTable('sessions', {
  id:                integer('id').primaryKey(),          // Momence session id
  name:              text('name').notNull(),              // "BUILD | Flow with Control | All Levels"
  category:          text('category').notNull(),          // "BUILD", "BURN JUMPBOARD", …
  level:             text('level'),                       // "All Levels", "Beginner", …
  teacher:           text('teacher'),
  starts_at:         text('starts_at').notNull(),         // ISO UTC
  ends_at:           text('ends_at').notNull(),
  duration_minutes:  integer('duration_minutes').notNull(),
  capacity:          integer('capacity'),
  tickets_sold:      integer('tickets_sold'),
  remaining:         integer('remaining'),
  waitlist_full:     integer('waitlist_full', { mode: 'boolean' }).notNull().default(false),
  is_cancelled:      integer('is_cancelled', { mode: 'boolean' }).notNull().default(false),
  link:              text('link').notNull(),
  first_seen_at:     text('first_seen_at').notNull(),
  updated_at:        text('updated_at').notNull(),
}, t => [index('sessions_starts_at').on(t.starts_at)])

// The people allowed in (by ALLOWED_EMAILS); a row is created on first sign-in.
export const users = sqliteTable('users', {
  id:              integer('id').primaryKey({ autoIncrement: true }),
  email:           text('email').notNull().unique(),
  name:            text('name').notNull(),
  ical_url:        text('ical_url'),                      // secret Google Calendar address — never sent to the browser
  booking_pattern: text('booking_pattern').notNull().default('pilates'),
  calendar_synced_at: text('calendar_synced_at'),
  calendar_error:  text('calendar_error'),
  created_at:      text('created_at').notNull(),
})

// Busy periods from each person's calendar, for the planning window only.
// Event titles are not stored; only whether the event looks like a pilates booking.
export const busyBlocks = sqliteTable('busy_blocks', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  user_id:     integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  starts_at:   text('starts_at').notNull(),
  ends_at:     text('ends_at').notNull(),
  is_booking:  integer('is_booking', { mode: 'boolean' }).notNull().default(false),
}, t => [index('busy_blocks_user_start').on(t.user_id, t.starts_at)])

export const votes = sqliteTable('votes', {
  user_id:     integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  session_id:  integer('session_id').notNull(),
  vote:        text('vote', { enum: ['yes', 'maybe', 'no'] }).notNull(),
  updated_at:  text('updated_at').notNull(),
}, t => [primaryKey({ columns: [t.user_id, t.session_id] })])

export const pushSubscriptions = sqliteTable('push_subscriptions', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  user_id:     integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  endpoint:    text('endpoint').notNull().unique(),
  p256dh:      text('p256dh').notNull(),
  auth:        text('auth').notNull(),
  created_at:  text('created_at').notNull(),
})

// Last outcome of each background job, shown on the settings page.
export const syncStatus = sqliteTable('sync_status', {
  job:         text('job').primaryKey(),
  ran_at:      text('ran_at').notNull(),
  ok:          integer('ok', { mode: 'boolean' }).notNull(),
  detail:      text('detail'),
})

// One row per notification sent to a person, keyed by what it was about
// ("plan:2027-01-04", "filling:12345"), so each nudge goes out at most once.
export const notificationsSent = sqliteTable('notifications_sent', {
  user_id:     integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  key:         text('key').notNull(),
  sent_at:     text('sent_at').notNull(),
}, t => [primaryKey({ columns: [t.user_id, t.key] })])
