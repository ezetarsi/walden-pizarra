/**
 * Estado de autenticación + lista de usuarios. Envolver la app con <AuthProvider>.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PublicUser } from '@shared/types'
import { api, setUnauthorizedHandler } from './api'

export type AuthStatus = 'loading' | 'anon' | 'authed'

export type AuthContextValue = {
  status: AuthStatus
  user: PublicUser | null
  users: PublicUser[]
  usersById: Record<string, PublicUser>
  login: (username: string, password: string) => Promise<PublicUser>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const LAST_USER_KEY = 'walden:last-user'

/** Último usuario que inició sesión en este navegador (para el saludo del login). */
export function getLastUsername(): string | null {
  try {
    return localStorage.getItem(LAST_USER_KEY)
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [user, setUser] = useState<PublicUser | null>(null)
  const [users, setUsers] = useState<PublicUser[]>([])

  const loadUsers = useCallback(async () => {
    try {
      const r = await api.users()
      setUsers(r.users)
    } catch {
      /* no crítico */
    }
  }, [])

  const refresh = useCallback(async () => {
    try {
      const r = await api.session()
      setUser(r.user)
      setStatus(r.user ? 'authed' : 'anon')
      if (r.user) void loadUsers()
    } catch {
      setUser(null)
      setStatus('anon')
    }
  }, [loadUsers])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null)
      setStatus('anon')
    })
    return () => setUnauthorizedHandler(null)
  }, [])

  const login = useCallback(
    async (username: string, password: string) => {
      const r = await api.login(username.trim().toLowerCase(), password)
      setUser(r.user)
      setStatus('authed')
      try {
        localStorage.setItem(LAST_USER_KEY, r.user.username)
      } catch {
        /* ignore */
      }
      void loadUsers()
      return r.user
    },
    [loadUsers],
  )

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } finally {
      setUser(null)
      setStatus('anon')
    }
  }, [])

  const value = useMemo<AuthContextValue>(() => {
    const usersById: Record<string, PublicUser> = {}
    for (const u of users) usersById[u.id] = u
    if (user && !usersById[user.id]) usersById[user.id] = user
    return { status, user, users, usersById, login, logout, refresh }
  }, [status, user, users, login, logout, refresh])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth() debe usarse dentro de <AuthProvider>')
  return ctx
}

/** Usuario logueado (para páginas protegidas). Lanza si no hay sesión. */
export function useRequiredUser(): PublicUser {
  const { user } = useAuth()
  if (!user) throw new Error('Se requiere sesión iniciada')
  return user
}
