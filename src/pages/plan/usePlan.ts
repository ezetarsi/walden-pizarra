import { useCallback, useEffect, useRef, useState } from 'react'
import { devDoc, type DevDoc } from '@shared/dev'
import { planDoc, todayAR, type PlanDoc } from '@shared/plan'
import { api, ApiError } from '@/lib/api'

export type DocState<T> = {
  /** loading = primera carga · ready = respondió el servidor (con o sin documento) · error = no se pudo cargar nunca. */
  status: 'loading' | 'ready' | 'error'
  /** null si todavía no se cargó ninguno o si no pasó la validación. */
  doc: T | null
  /** El servidor devolvió un documento pero no respeta el formato. */
  invalid: boolean
  error: string | null
  /** El último refresco falló: se muestran los datos anteriores. */
  stale: boolean
}

export type PlanState = Omit<DocState<PlanDoc>, 'doc'> & { plan: PlanDoc | null }

const REFRESH_MS = 60_000

type Schema<T> = { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }

/**
 * Documento de solo lectura (GET validado con zod), con refresco al volver a la pestaña, al
 * recuperar el foco o la conexión, y cada 60 s mientras está visible. Si la respuesta no cambió
 * no re-renderiza.
 */
function useRemoteDoc<T>(fetchRaw: () => Promise<unknown>, schema: Schema<T>, failMessage: string) {
  const [state, setState] = useState<DocState<T>>({ status: 'loading', doc: null, invalid: false, error: null, stale: false })
  const inflight = useRef(false)
  const last = useRef<string | null>(null)

  const load = useCallback(
    async (silent: boolean, isMounted: () => boolean) => {
      if (inflight.current) return
      inflight.current = true
      if (!silent) setState((s) => (s.status === 'error' ? { ...s, status: 'loading', error: null } : s))
      try {
        const rawDoc = await fetchRaw()
        if (!isMounted()) return
        const raw = JSON.stringify(rawDoc ?? null)
        if (raw === last.current) {
          setState((s) => (s.stale || s.error ? { ...s, stale: false, error: null } : s))
          return
        }
        last.current = raw
        if (rawDoc == null) {
          setState({ status: 'ready', doc: null, invalid: false, error: null, stale: false })
          return
        }
        const parsed = schema.safeParse(rawDoc)
        setState(
          parsed.success
            ? { status: 'ready', doc: parsed.data, invalid: false, error: null, stale: false }
            : { status: 'ready', doc: null, invalid: true, error: null, stale: false },
        )
      } catch (err) {
        if (!isMounted()) return
        const message = err instanceof ApiError ? err.message : failMessage
        setState((s) => (s.status === 'ready' ? { ...s, error: message, stale: true } : { ...s, status: 'error', error: message }))
      } finally {
        inflight.current = false
      }
    },
    [fetchRaw, schema, failMessage],
  )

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

const fetchPlan = () => api.plan().then((r) => r.plan)
const fetchDev = () => api.dev().then((r) => r.dev)

/** GET /api/plan (plan de implementación) validado con `planDoc`. */
export function usePlan() {
  const { doc, ...rest } = useRemoteDoc<PlanDoc>(fetchPlan, planDoc, 'No pudimos cargar el plan.')
  return { ...rest, plan: doc }
}

/** GET /api/plan/desarrollo (timeline de desarrollo) validado con `devDoc`. Misma política de refresco. */
export function useDev() {
  const { doc, ...rest } = useRemoteDoc<DevDoc>(fetchDev, devDoc, 'No pudimos cargar el timeline de desarrollo.')
  return { ...rest, dev: doc }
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
