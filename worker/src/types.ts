export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  MOMENCE_HOST_ID: string
  STUDIO_TZ: string
  PUBLIC_ORIGIN: string
  LOGIN_WITH_LINK_SECRET: string
  ALLOWED_EMAILS: string
  ADMIN_EMAIL: string
  VAPID_PUBLIC_KEY: string
  VAPID_PRIVATE_KEY: string
}

export interface AuthUser {
  id: number
  email: string
  name: string
}

export type AppEnv = { Bindings: Env; Variables: { user: AuthUser } }
