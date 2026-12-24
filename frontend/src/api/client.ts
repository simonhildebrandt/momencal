import axios from 'axios'

export const TOKEN_KEY = 'momencal_token'

export const api = axios.create({
  baseURL: (import.meta.env.API_BASE as string) || '',
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  res => res,
  err => {
    const status = err.response?.status
    if (status === 401) {
      localStorage.removeItem(TOKEN_KEY)
      window.location.href = '/login?error=auth'
    } else if (status === 403) {
      localStorage.removeItem(TOKEN_KEY)
      window.location.href = '/login?error=private'
    }
    return Promise.reject(err)
  }
)

export function errorMessage(err: unknown): string {
  const e = err as { response?: { data?: { error?: string } }; message?: string }
  return e.response?.data?.error ?? e.message ?? String(err)
}
