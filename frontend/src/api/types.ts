export type Vote = 'yes' | 'maybe' | 'no'
export type Availability = 'free' | 'busy' | 'booked'

export interface SessionPlan {
  id: number
  name: string
  category: string
  level: string | null
  teacher: string | null
  starts_at: string
  ends_at: string
  duration_minutes: number
  capacity: number | null
  remaining: number | null
  waitlist_full: boolean
  is_cancelled: boolean
  link: string
  /** tight: something else in their calendar within 15 minutes of the class */
  people: Record<string, { availability: Availability; tight: boolean; vote: Vote | null }>
  spotsNeeded: number
  enoughSpots: boolean
  isPast: boolean
  candidate: boolean
  agreed: boolean
  allBooked: boolean
}

export interface PersonWeek {
  id: number
  name: string
  bookings: number
  quota: number
  calendarConnected: boolean
  calendarSyncedAt: string | null
  calendarOk: boolean
}

export interface Plan {
  week: {
    start: string
    end: string
    target: string
    prev: string
    next: string
    publishedFrom: string | null
    publishedTo: string | null
  }
  timeZone: string
  me: number
  /** Everyone allowed in, including anyone who hasn't signed in yet */
  expectedPeople: number
  people: PersonWeek[]
  sessions: SessionPlan[]
  scheduleSyncedAt: string | null
}

export interface Settings {
  id: number
  email: string
  name: string
  calendarConnected: boolean
  calendarSyncedAt: string | null
  calendarError: string | null
  bookingPattern: string
  jobs: { job: string; ran_at: string; ok: boolean; detail: string | null }[]
}
