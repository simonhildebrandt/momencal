import { api } from './client'
import type { Plan, Settings, Vote } from './types'

export const getPlan = (week?: string) =>
  api.get<Plan>('/api/plan', { params: week ? { week } : {} }).then(r => r.data)

export const setVote = (sessionId: number, vote: Vote | null) =>
  api.put(`/api/votes/${sessionId}`, { vote })

export const getSettings = () => api.get<Settings>('/api/me').then(r => r.data)

export const saveSettings = (body: { name?: string; icalUrl?: string | null; bookingPattern?: string }) =>
  api.put<Settings>('/api/me', body).then(r => r.data)

export const syncNow = () => api.post('/api/sync').then(r => r.data)

export const sendTestPush = () => api.post<{ delivered: number }>('/api/push/test').then(r => r.data)
