// Client for Momence's public, unauthenticated schedule API — the same one the
// embeddable "host schedule" widget uses. Undocumented, so keep the parsing forgiving.

const BASE = 'https://readonly-api.momence.com/host-plugins/host'
const PAGE_SIZE = 100 // the API's maximum

interface RawSession {
  id: number
  sessionName: string
  teacher?: string | null
  startsAt: string
  endsAt: string
  durationMinutes: number
  capacity?: number | null
  ticketsSold?: number | null
  remainingSpots?: { remaining?: number | null } | null
  waitlistFull?: boolean
  isCancelled?: boolean
  link?: string
  semester?: unknown
  course?: unknown
}

export interface MomenceSession {
  id: number
  name: string
  category: string
  level: string | null
  teacher: string | null
  starts_at: string
  ends_at: string
  duration_minutes: number
  capacity: number | null
  tickets_sold: number | null
  remaining: number | null
  waitlist_full: boolean
  is_cancelled: boolean
  link: string
}

/** "BUILD | Flow with Control | All Levels" → category "BUILD", level "All Levels". */
export function splitName(name: string): { category: string; level: string | null } {
  const segments = name.split('|').map(s => s.trim()).filter(Boolean)
  const category = (segments[0] ?? name).toUpperCase()
  const level = segments.length >= 3 ? segments[segments.length - 1] : null
  return { category, level }
}

export function normalise(raw: RawSession): MomenceSession {
  const { category, level } = splitName(raw.sessionName)
  return {
    id: raw.id,
    name: raw.sessionName,
    category,
    level,
    teacher: raw.teacher?.replace(/\s+/g, ' ').trim() || null,
    starts_at: raw.startsAt,
    ends_at: raw.endsAt,
    duration_minutes: raw.durationMinutes,
    capacity: raw.capacity ?? null,
    tickets_sold: raw.ticketsSold ?? null,
    remaining: raw.remainingSpots?.remaining ?? null,
    waitlist_full: !!raw.waitlistFull,
    is_cancelled: !!raw.isCancelled,
    link: raw.link ?? `https://momence.com/s/${raw.id}`,
  }
}

/** All drop-in classes between `from` and `to`. Multi-week courses are left out. */
export async function fetchSessions(hostId: string, from: Date, to: Date): Promise<MomenceSession[]> {
  const out: MomenceSession[] = []
  for (let page = 0; page < 20; page++) {
    const url = new URL(`${BASE}/${hostId}/host-schedule/sessions`)
    url.searchParams.set('fromDate', from.toISOString())
    url.searchParams.set('toDate', to.toISOString())
    url.searchParams.set('pageSize', String(PAGE_SIZE))
    url.searchParams.set('page', String(page))

    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error(`Momence ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const body = await res.json() as { payload?: RawSession[]; pagination?: { totalCount?: number } }
    const rows = body.payload ?? []

    for (const raw of rows) {
      if (raw.semester || raw.course) continue
      out.push(normalise(raw))
    }
    const total = body.pagination?.totalCount ?? 0
    if (rows.length < PAGE_SIZE || (page + 1) * PAGE_SIZE >= total) break
  }
  return out
}
