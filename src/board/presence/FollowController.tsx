/**
 * "Seguir" a otra persona: mi vista acompaña su área visible (viewRect).
 *
 * - Solo se mueve cuando SU vista cambia (no con cada movimiento de su cursor).
 * - El primer salto es animado; los siguientes son cortos y con salida suave (ease-out), así
 *   una animación interrumpida por la próxima actualización igual avanza casi todo el camino.
 * - Cualquier pan/zoom manual deja de seguir (lo maneja el lienzo).
 * - Al empezar a seguir se limpia la selección (el inspector no tapa la vista).
 * - Si se corta MI conexión, y-websocket borra la presencia de todos: eso no es "se fue".
 */
import { useEffect, useRef } from 'react'
import { useReactFlow } from '@xyflow/react'
import { toast } from 'sonner'
import { useBoard } from '../BoardContext'
import { useBoardInternals } from '../internals'
import { useCanvasUi } from '../canvasUi'
import { motionMs } from '../utils'

const easeOut = (t: number) => 1 - (1 - t) ** 3
/** Después de reconectar, cuánto esperamos a que llegue la presencia de los demás. */
const RECONNECT_GRACE_MS = 4000

export function FollowController() {
  const { presence, binding, yboard } = useBoardInternals()
  const { setEditingNodeId } = useBoard()
  const { following, setFollowing } = useCanvasUi()
  const rf = useReactFlow()
  const rfRef = useRef(rf)
  rfRef.current = rf
  const setEditingRef = useRef(setEditingNodeId)
  setEditingRef.current = setEditingNodeId

  useEffect(() => {
    if (following == null) return
    const target = following
    const { provider } = yboard
    let name = presence.getState(target)?.user.name ?? 'esa persona'
    let first = true
    let graceTimer: ReturnType<typeof setTimeout> | null = null

    // Lo que tengo seleccionado (y el inspector) taparía la vista de la otra persona.
    binding.setSelection([], [])
    setEditingRef.current(null)

    const go = () => {
      const rect = presence.getViewRect(target)
      if (!rect) return
      void rfRef.current.fitBounds(
        rect,
        first ? { duration: motionMs(550), padding: 0 } : { duration: motionMs(200), padding: 0, ease: easeOut, interpolate: 'linear' },
      )
      first = false
    }

    const checkAlive = () => {
      const st = presence.getState(target)
      if (st) {
        name = st.user.name
        return
      }
      // Sin conexión propia no sabemos nada de los demás: esperamos a reconectar.
      if (!provider.wsconnected) return
      toast(`${name} salió de la pizarra`, { description: 'Tu vista vuelve a ser libre.' })
      setFollowing(null)
    }

    const onStatus = ({ status }: { status: string }) => {
      if (status !== 'connected') return
      if (graceTimer) clearTimeout(graceTimer)
      graceTimer = setTimeout(() => {
        graceTimer = null
        checkAlive()
        go()
      }, RECONNECT_GRACE_MS)
    }

    go()
    const offView = presence.subscribeViewports((id) => {
      if (id === target) go()
    })
    const offPeers = presence.subscribePeers(checkAlive)
    provider.on('status', onStatus)
    return () => {
      offView()
      offPeers()
      provider.off('status', onStatus)
      if (graceTimer) clearTimeout(graceTimer)
    }
  }, [following, presence, binding, yboard, setFollowing])

  return null
}
