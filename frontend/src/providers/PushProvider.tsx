import { createContext, useContext, type ReactNode } from 'react'
import { api } from '../api/client'

interface PushContextValue {
  supported: boolean
  subscribe: () => Promise<void>
}

const PushContext = createContext<PushContextValue | null>(null)

const VAPID_PUBLIC_KEY = import.meta.env.VAPID_PUBLIC_KEY as string

export function PushProvider({ children }: { children: ReactNode }) {
  const supported = !!VAPID_PUBLIC_KEY && typeof navigator !== 'undefined'
    && 'serviceWorker' in navigator && 'PushManager' in window

  async function subscribe() {
    if (!supported) throw new Error('Push notifications are not available here')

    const permission = await Notification.requestPermission()
    if (permission !== 'granted') throw new Error('Notification permission denied')

    const registration = await navigator.serviceWorker.register('/sw.js')
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: VAPID_PUBLIC_KEY,
    })
    await api.post('/api/push/subscribe', subscription.toJSON())
  }

  return (
    <PushContext.Provider value={{ supported, subscribe }}>
      {children}
    </PushContext.Provider>
  )
}

export function usePush() {
  const ctx = useContext(PushContext)
  if (!ctx) throw new Error('usePush must be used within PushProvider')
  return ctx
}
