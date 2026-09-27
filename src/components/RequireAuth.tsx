import type { ReactNode } from 'react'
import { Redirect } from 'wouter'
import { useAuth } from '@/lib/auth'
import { loginUrlForCurrentLocation } from '@/lib/nav'
import { SplashScreen } from './SplashScreen'

/**
 * Envuelve rutas protegidas: splash mientras se verifica la sesión y, si no hay
 * sesión, redirige a /login?next=<ruta actual>.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  if (status === 'loading') return <SplashScreen />
  if (status === 'anon') return <Redirect to={loginUrlForCurrentLocation()} replace />
  return <>{children}</>
}
