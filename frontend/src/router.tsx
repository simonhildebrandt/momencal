import { createBrowserRouter, Navigate, useLocation } from 'react-router-dom'
import { lazy, Suspense, type ReactNode } from 'react'
import { Shell } from './components/Shell'
import { useAuth } from './providers/AuthProvider'

const PlanPage     = lazy(() => import('./pages/PlanPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const LoginPage    = lazy(() => import('./pages/LoginPage'))

function Private({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  const loc = useLocation()
  if (!token) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  return <Shell><Suspense fallback={null}>{children}</Suspense></Shell>
}

export const router = createBrowserRouter([
  { path: '/',         element: <Private><PlanPage /></Private> },
  { path: '/settings', element: <Private><SettingsPage /></Private> },
  { path: '/login',    element: <Suspense fallback={null}><LoginPage /></Suspense> },
  { path: '*',         element: <Navigate to="/" replace /> },
])
