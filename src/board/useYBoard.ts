/**
 * Ciclo de vida del Y.Doc + WebsocketProvider + UndoManager + presencia de una pizarra.
 *
 * Todo se crea DENTRO de un efecto (y se destruye en su cleanup) para que el
 * doble montaje de StrictMode no deje sockets ni observers colgados.
 */
import { useEffect, useState } from 'react'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import { toast } from 'sonner'
import type { AwarenessState, PublicUser } from '@shared/types'
import { edgesMap, LOCAL_ORIGIN, nodesMap } from '@shared/yboard'
import { api, ApiError, wsBaseUrl } from '@/lib/api'
import type { SyncStatus } from './BoardContext'
import { PresenceStore } from './presence/PresenceStore'
import { takeRecovery } from './recovery'

/** Problemas de conexión que la UI muestra de forma especial. */
export type ConnectionProblem = 'deleted' | 'expired' | 'offline' | null

export type YBoard = {
  doc: Y.Doc
  provider: WebsocketProvider
  undoManager: Y.UndoManager
  presence: PresenceStore
}

export type YBoardState = {
  board: YBoard | null
  status: SyncStatus
  /** true desde que llegó el estado inicial del servidor (se mantiene aunque haya reconexiones). */
  synced: boolean
  /** true si alguna vez se conectó (para distinguir "reconectando" de "no conecta"). */
  everConnected: boolean
  problem: ConnectionProblem
  /** Nombre/emoji en vivo (doc.getMap('meta')), si alguien lo cambió. */
  metaName: string | null
  metaEmoji: string | null
}

/** Origen para cambios de metadatos (no entran en deshacer). */
export const META_ORIGIN = 'walden:meta'
/** Origen al mezclar cambios rescatados tras volver a iniciar sesión (no entran en deshacer). */
export const RECOVER_ORIGIN = 'walden:recover'

export function useYBoard(boardId: string, me: PublicUser | null, enabled = true): YBoardState {
  const [board, setBoard] = useState<YBoard | null>(null)
  const [status, setStatus] = useState<SyncStatus>('connecting')
  const [synced, setSynced] = useState(false)
  const [everConnected, setEverConnected] = useState(false)
  const [problem, setProblem] = useState<ConnectionProblem>(null)
  const [metaName, setMetaName] = useState<string | null>(null)
  const [metaEmoji, setMetaEmoji] = useState<string | null>(null)

  const meId = me?.id
  const meName = me?.displayName
  const meColor = me?.color
  const meInitials = me?.initials

  useEffect(() => {
    if (!enabled || !meId || !meName || !meColor) return
    let disposed = false
    const doc = new Y.Doc()
    const provider = new WebsocketProvider(wsBaseUrl(), boardId, doc, {
      disableBc: true,
      maxBackoffTime: 5000,
    })
    const undoManager = new Y.UndoManager([nodesMap(doc), edgesMap(doc)], {
      trackedOrigins: new Set([LOCAL_ORIGIN]),
      captureTimeout: 400,
    })
    const initial: AwarenessState = {
      user: { id: meId, name: meName, color: meColor, initials: meInitials ?? meName.slice(0, 1).toUpperCase() },
      cursor: null,
      selection: [],
      editing: null,
      presenting: null,
    }
    provider.awareness.setLocalState(initial)
    const presence = new PresenceStore(provider.awareness)

    // ── Metadatos en vivo ──
    const meta = doc.getMap<unknown>('meta')
    const readMeta = () => {
      const n = meta.get('name')
      const e = meta.get('emoji')
      setMetaName(typeof n === 'string' && n.trim() ? n : null)
      setMetaEmoji(typeof e === 'string' && e.trim() ? e : null)
    }
    meta.observe(readMeta)

    // ── Estado de conexión ──
    let connectedThisAttempt = false
    let failedAttempts = 0
    let lastCheck = 0
    let checking = false

    const onStatus = ({ status: s }: { status: SyncStatus }) => {
      if (disposed) return
      setStatus(s)
      if (s === 'connecting') connectedThisAttempt = false
      if (s === 'connected') {
        connectedThisAttempt = true
        failedAttempts = 0
        setEverConnected(true)
        setProblem((p) => (p === 'offline' ? null : p))
      }
    }

    let recovered = false
    const onSync = (isSynced: boolean) => {
      if (disposed || !isSynced) return
      setSynced(true)
      // Cambios que quedaron sin sincronizar cuando venció la sesión (ver recovery.ts).
      if (recovered) return
      recovered = true
      const update = takeRecovery(boardId, meId)
      if (!update) return
      try {
        const before = Y.encodeStateVector(doc).join(',')
        Y.applyUpdate(doc, update, RECOVER_ORIGIN)
        if (Y.encodeStateVector(doc).join(',') !== before) {
          toast.success('Recuperamos tus cambios', { description: 'Lo que habías hecho antes de que venciera la sesión ya está en la pizarra.' })
        }
      } catch {
        /* estado guardado inválido: lo ignoramos */
      }
    }

    /** El servidor cerró con un código "permanente" (4400–4499). */
    const onClosed = (ev: { code: number; reason: string }) => {
      if (disposed) return
      if (ev.code === 4404) setProblem('deleted')
      else if (ev.code === 4401 || ev.code === 4403) setProblem('expired')
    }

    /** Si el socket no logra abrir, preguntamos a la API por qué (sesión, pizarra borrada o red). */
    const diagnose = async () => {
      if (checking || Date.now() - lastCheck < 12_000) return
      checking = true
      lastCheck = Date.now()
      try {
        await api.getBoard(boardId)
        if (!disposed) setProblem((p) => (p === 'deleted' || p === 'expired' ? p : 'offline'))
      } catch (err) {
        if (disposed) return
        if (err instanceof ApiError && err.status === 401) {
          setProblem('expired')
          provider.disconnect()
        } else if (err instanceof ApiError && err.status === 404) {
          setProblem('deleted')
          provider.disconnect()
        } else {
          setProblem((p) => (p === 'deleted' || p === 'expired' ? p : 'offline'))
        }
      } finally {
        checking = false
      }
    }

    const onConnectionClose = (ev: CloseEvent | null) => {
      if (disposed) return
      // 1009: el cambio dejaría la pizarra por encima del tamaño máximo que acepta el servidor.
      // y-websocket reintenta solo; avisamos una vez (el id evita toasts repetidos).
      if (ev?.code === 1009) {
        toast.error('La pizarra superó el tamaño máximo', {
          id: 'wz-board-too-big',
          description: 'El último cambio no se pudo guardar. Probá deshacerlo o dividir el contenido en otra pizarra.',
          duration: 10_000,
        })
      }
      if (!connectedThisAttempt) failedAttempts++
      connectedThisAttempt = false
      if (failedAttempts >= 2) void diagnose()
    }

    provider.on('status', onStatus)
    provider.on('sync', onSync)
    provider.on('closed', onClosed)
    provider.on('connection-close', onConnectionClose)

    setBoard({ doc, provider, undoManager, presence })

    return () => {
      disposed = true
      provider.off('status', onStatus)
      provider.off('sync', onSync)
      provider.off('closed', onClosed)
      provider.off('connection-close', onConnectionClose)
      meta.unobserve(readMeta)
      presence.destroy()
      undoManager.destroy()
      provider.destroy()
      doc.destroy()
      setBoard(null)
      setStatus('connecting')
      setSynced(false)
      setEverConnected(false)
      setProblem(null)
      setMetaName(null)
      setMetaEmoji(null)
    }
  }, [enabled, boardId, meId, meName, meColor, meInitials])

  return { board, status, synced, everConnected, problem, metaName, metaEmoji }
}
