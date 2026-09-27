import { useCallback, useEffect, useRef, useState } from 'react'
import type { BoardSummary } from '@shared/types'
import { api, ApiError } from '@/lib/api'
import { mergeBoards } from './mergeBoards'

export type BoardsListState = {
  status: 'loading' | 'ready' | 'error'
  boards: BoardSummary[]
  /** Mensaje del último error (carga inicial o refresco). */
  error: string | null
  /** true si el último refresco en segundo plano falló (se muestran datos anteriores). */
  stale: boolean
}

const REFRESH_MS = 30_000

const byUpdatedDesc = (a: BoardSummary, b: BoardSummary) => b.updatedAt - a.updatedAt

/**
 * Lista de pizarras con refresco automático: al volver a la pestaña
 * (visibilitychange) y cada 30 s mientras está visible.
 */
export function useBoardsList() {
  const [state, setState] = useState<BoardsListState>({ status: 'loading', boards: [], error: null, stale: false })
  const inflight = useRef(false)
  const mounted = useRef(true)
  /** Borradas en esta sesión: un refresco que ya estaba en vuelo no las vuelve a mostrar. */
  const deleted = useRef(new Set<string>())

  const load = useCallback(async (silent = false) => {
    if (inflight.current) return
    inflight.current = true
    if (!silent) setState((s) => (s.status === 'error' ? { ...s, status: 'loading', error: null } : s))
    try {
      const r = await api.listBoards()
      const boards = r.boards.filter((b) => !deleted.current.has(b.id)).sort(byUpdatedDesc)
      if (mounted.current) {
        setState((s) => {
          const merged = mergeBoards(s.boards, boards)
          if (merged === s.boards && s.status === 'ready' && !s.error && !s.stale) return s
          return { status: 'ready', boards: merged, error: null, stale: false }
        })
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'No pudimos cargar las pizarras.'
      if (mounted.current) {
        setState((s) =>
          s.status === 'ready' ? { ...s, error: message, stale: true } : { status: 'error', boards: [], error: message, stale: false },
        )
      }
    } finally {
      inflight.current = false
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void load()
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void load(true)
    }
    document.addEventListener('visibilitychange', refreshIfVisible)
    window.addEventListener('online', refreshIfVisible)
    const timer = window.setInterval(refreshIfVisible, REFRESH_MS)
    return () => {
      mounted.current = false
      document.removeEventListener('visibilitychange', refreshIfVisible)
      window.removeEventListener('online', refreshIfVisible)
      window.clearInterval(timer)
    }
  }, [load])

  /** Inserta o reemplaza una pizarra (después de crear/editar/duplicar). */
  const upsert = useCallback((board: BoardSummary) => {
    setState((s) => {
      const rest = s.boards.filter((b) => b.id !== board.id)
      return { ...s, status: 'ready', boards: [board, ...rest].sort(byUpdatedDesc) }
    })
  }, [])

  const remove = useCallback((id: string) => {
    deleted.current.add(id)
    setState((s) => ({ ...s, boards: s.boards.filter((b) => b.id !== id) }))
  }, [])

  const reload = useCallback(() => load(false), [load])

  return { ...state, reload, upsert, remove }
}
