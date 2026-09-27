import { useCallback, useEffect, useRef, useState } from 'react'
import { planDoc, todayAR, type PlanDoc } from '@shared/plan'
import { api, ApiError } from '@/lib/api'

export type PlanState = {
  /** loading = primera carga · ready = respondió el servidor (con o sin plan) · error = no se pudo cargar nunca. */
  status: 'loading' | 'ready' | 'error'
  /** null si todavía no se cargó ninguno o si no pasó la validación. */
  plan: PlanDoc | null
  /** El servidor devolvió un plan pero no respeta el formato. */
  invalid: boolean
  error: string | null
  /** El último refresco falló: se muestran los datos anteriores. */
  stale: boolean
}

const REFRESH_MS = 60_000

/**
 * GET /api/plan validado con `planDoc`, con refresco al volver a la pestaña, al recuperar
 * el foco o la conexión, y cada 60 s mientras está visible. Si la respuesta no cambió no
 * re-renderiza.
 */
export function usePlan() {
  const [state, setState] = useState<PlanState>({ status: 'loading', plan: null, invalid: false, error: null, stale: false })
  const inflight = useRef(false)
  const last = useRef<string | null>(null)

  const load = useCallback(async (silent: boolean, isMounted: () => boolean) => {
    if (inflight.current) return
    inflight.current = true
    if (!silent) setState((s) => (s.status === 'error' ? { ...s, status: 'loading', error: null } : s))
    try {
      const r = await api.plan()
      if (!isMounted()) return
      const raw = JSON.stringify(r.plan ?? null)
      if (raw === last.current) {
        setState((s) => (s.stale || s.error ? { ...s, stale: false, error: null } : s))
        return
      }
      last.current = raw
      if (r.plan == null) {
        setState({ status: 'ready', plan: null, invalid: false, error: null, stale: false })
        return
      }
      const parsed = planDoc.safeParse(r.plan)
      setState(
        parsed.success
          ? { status: 'ready', plan: parsed.data, invalid: false, error: null, stale: false }
          : { status: 'ready', plan: null, invalid: true, error: null, stale: false },
      )
    } catch (err) {
      if (!isMounted()) return
      const message = err instanceof ApiError ? err.message : 'No pudimos cargar el plan.'
      setState((s) => (s.status === 'ready' ? { ...s, error: message, stale: true } : { ...s, status: 'error', error: message }))
    } finally {
      inflight.current = false
    }
  }, [])

  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    const isMounted = () => mountedRef.current
    void load(false, isMounted)
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void load(true, isMounted)
    }
    document.addEventListener('visibilitychange', refreshIfVisible)
    window.addEventListener('focus', refreshIfVisible)
    window.addEventListener('online', refreshIfVisible)
    const timer = window.setInterval(refreshIfVisible, REFRESH_MS)
    return () => {
      mountedRef.current = false
      document.removeEventListener('visibilitychange', refreshIfVisible)
      window.removeEventListener('focus', refreshIfVisible)
      window.removeEventListener('online', refreshIfVisible)
      window.clearInterval(timer)
    }
  }, [load])

  const reload = useCallback(() => load(false, () => mountedRef.current), [load])

  return { ...state, reload }
}

/** "Ahora" que se actualiza cada `ms` (para "hace X" y para cambiar de día a medianoche). */
export function useNow(ms = 60_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    const onVis = () => {
      if (document.visibilityState === 'visible') setNow(Date.now())
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [ms])
  return now
}

/** Hoy en Argentina ('AAAA-MM-DD'), reactivo. */
export function useTodayAR(): { today: string; now: number } {
  const now = useNow()
  return { today: todayAR(new Date(now)), now }
}
