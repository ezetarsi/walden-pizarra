/**
 * Avisos flotantes arriba al centro: conexión (reconectando / sin conexión),
 * pizarra eliminada o sesión vencida (pantalla completa), "Siguiendo a…" y
 * "X está presentando · Seguir".
 */
import { useSyncExternalStore } from 'react'
import * as D from '@radix-ui/react-dialog'
import { AnimatePresence, motion } from 'motion/react'
import { useLocation } from 'wouter'
import { Eye, LogIn, Presentation as PresentationIcon, Trash, WifiOff } from 'lucide-react'
import { Avatar, Button } from '@/ui'
import type { SyncStatus } from './BoardContext'
import type { ConnectionProblem } from './useYBoard'
import { useBoard } from './BoardContext'
import { useBoardInternals } from './internals'
import { useCanvasUi } from './canvasUi'
import { saveRecovery } from './recovery'

const bannerMotion = {
  initial: { opacity: 0, y: -10, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -8, scale: 0.98 },
  transition: { duration: 0.18 },
}

export function ConnectionBanner({
  status,
  synced,
  everConnected,
  problem,
}: {
  status: SyncStatus
  synced: boolean
  everConnected: boolean
  problem: ConnectionProblem
}) {
  if (problem === 'deleted' || problem === 'expired') return <Blocker deleted={problem === 'deleted'} />

  const reconnecting = (everConnected || synced) && status !== 'connected'
  const offline = problem === 'offline' && status !== 'connected'
  const show = reconnecting || offline

  return (
    <AnimatePresence>
        {show ? (
          <motion.div key="conn" className="wz-banner is-warning glass" role="status" {...bannerMotion}>
            <WifiOff size={15} />
            <span>
              {offline && !everConnected ? 'No pudimos conectarnos con el servidor.' : 'Se cortó la conexión.'}{' '}
              <span className="text-muted">Reintentando…</span>
            </span>
          </motion.div>
        ) : null}
    </AnimatePresence>
  )
}

/**
 * Pizarra eliminada / sesión vencida: diálogo modal de verdad (foco atrapado en el botón, el
 * resto de la página inerte para el teclado y los lectores de pantalla). No se cierra con Esc
 * ni con clic afuera: la única salida es el botón.
 */
function Blocker({ deleted }: { deleted: boolean }) {
  const [, navigate] = useLocation()
  const { boardId, me } = useBoard()
  const { yboard } = useBoardInternals()

  const onAction = () => {
    if (deleted) {
      navigate('/')
      return
    }
    // Lo que no llegó al servidor se rescata al volver a entrar (ver recovery.ts).
    saveRecovery(boardId, me.id, yboard.doc)
    navigate(`/login?next=${encodeURIComponent(location.pathname)}`)
  }

  const prevent = (e: Event) => e.preventDefault()

  return (
    <D.Root open modal>
      <D.Portal>
        <D.Overlay className="wz-blocker">
          <D.Content
            role="alertdialog"
            onEscapeKeyDown={prevent}
            onPointerDownOutside={prevent}
            onInteractOutside={prevent}
            asChild
          >
            <motion.div className="wz-blocker-card glass focus:outline-none" {...bannerMotion}>
              <div className={deleted ? 'wz-blocker-icon is-danger' : 'wz-blocker-icon'} aria-hidden="true">
                {deleted ? <Trash size={22} /> : <LogIn size={22} />}
              </div>
              <D.Title className="mt-4 text-lg font-semibold tracking-tight text-fg">
                {deleted ? 'Esta pizarra fue eliminada' : 'Tu sesión venció'}
              </D.Title>
              <D.Description className="mt-1.5 text-sm leading-relaxed text-muted">
                {deleted
                  ? 'Alguien la eliminó mientras la tenías abierta. Podés volver al tablero y abrir otra.'
                  : 'Por seguridad, volvé a iniciar sesión para seguir editando. Lo que hiciste sin conexión se recupera al volver.'}
              </D.Description>
              <Button variant="primary" className="mt-5 w-full" onClick={onAction}>
                {deleted ? 'Volver al tablero' : 'Iniciar sesión'}
              </Button>
            </motion.div>
          </D.Content>
        </D.Overlay>
      </D.Portal>
    </D.Root>
  )
}

export function PresenceBanner() {
  const { presence } = useBoardInternals()
  const { following, setFollowing, presenting } = useCanvasUi()
  const peers = useSyncExternalStore(presence.subscribePeers, presence.getPeers)

  const followed = following != null ? peers.find((p) => p.clientId === following) : undefined
  const presenter = presenting == null ? peers.find((p) => p.presenting && p.clientId !== following) : undefined

  return (
    <AnimatePresence mode="popLayout">
        {followed ? (
          <motion.div
            key={`f-${followed.clientId}`}
            className="wz-banner is-follow glass"
            style={{ ['--c' as string]: followed.user.color }}
            {...bannerMotion}
          >
            <Avatar user={followed.user} size="xs" />
            <span>
              Siguiendo a <strong>{followed.user.name}</strong>
              {followed.presenting ? <span className="text-muted"> · {followed.presenting.title}</span> : null}
            </span>
            <button type="button" className="wz-banner-action" onClick={() => setFollowing(null)}>
              Dejar de seguir
            </button>
          </motion.div>
        ) : presenter?.presenting ? (
          <motion.div
            key={`p-${presenter.clientId}`}
            className="wz-banner is-follow glass"
            style={{ ['--c' as string]: presenter.user.color }}
            {...bannerMotion}
          >
            <PresentationIcon size={15} />
            <span>
              <strong>{presenter.user.name}</strong> está presentando
              <span className="text-muted">
                {' '}
                · {presenter.presenting.index + 1}/{presenter.presenting.total}
              </span>
            </span>
            <button type="button" className="wz-banner-action" onClick={() => setFollowing(presenter.clientId)}>
              <Eye size={13} />
              Seguir
            </button>
          </motion.div>
        ) : null}
    </AnimatePresence>
  )
}
