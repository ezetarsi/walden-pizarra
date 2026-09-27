/**
 * Página de una pizarra (/b/:boardId). Carga los datos, abre el Y.Doc en tiempo
 * real y arma el layout: barra superior, lienzo, dock, inspector y paneles.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { AnimatePresence, motion } from 'motion/react'
import { useLocation } from 'wouter'
import { ArrowLeft, RefreshCw, SearchX } from 'lucide-react'
import type { BoardSummary, PublicUser } from '@shared/types'
import { api, ApiError } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Button, Spinner } from '@/ui'
import { BoardLoading } from '@/components/BoardLoading'
import { WidgetErrorBoundary } from '@/components/ErrorBoundary'
import { BoardProvider } from './BoardProvider'
import { CanvasUiProvider, useCanvasUi } from './canvasUi'
import { useYBoard, type YBoardState } from './useYBoard'
import { Canvas, InitialFit } from './Canvas'
import { TopBar } from './TopBar'
import { Toolbar } from './Toolbar'
import { QuickAddMenu } from './QuickAddMenu'
import { ContextMenu } from './ContextMenu'
import { CommandPalette } from './CommandPalette'
import { ShortcutsHelp } from './ShortcutsHelp'
import { ImportDialog } from './ImportDialog'
import { HistoryPanel } from './HistoryPanel'
import { Presentation } from './Presentation'
import { EmptyBoard } from './EmptyBoard'
import { WelcomeTip } from './WelcomeTip'
import { ConnectionBanner, PresenceBanner } from './ConnectionBanner'
import { useShortcuts } from './useShortcuts'
import { Inspector } from './inspector/Inspector'
import './board.css'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; board: BoardSummary }
  | { status: 'notfound' }
  | { status: 'error'; message: string }

export function BoardPage({ boardId }: { boardId: string }) {
  const { user, users, usersById } = useAuth()
  const [load, setLoad] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [, navigate] = useLocation()

  useEffect(() => {
    let cancelled = false
    setLoad({ status: 'loading' })
    api
      .getBoard(boardId)
      .then((r) => {
        if (!cancelled) setLoad({ status: 'ready', board: r.board })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (err instanceof ApiError && err.status === 404) setLoad({ status: 'notfound' })
        else if (err instanceof ApiError && err.status === 401) setLoad({ status: 'loading' }) // el shell redirige al login
        else setLoad({ status: 'error', message: err instanceof Error ? err.message : 'Error desconocido' })
      })
    return () => {
      cancelled = true
    }
  }, [boardId, attempt])

  const y = useYBoard(boardId, user, load.status === 'ready')

  // Nombre/emoji efectivos: en vivo (meta del Y.Doc) si existen; si no, los de la API.
  const summary = load.status === 'ready' ? load.board : null
  const name = y.metaName ?? summary?.name ?? 'Pizarra'
  const emoji = y.metaEmoji ?? summary?.emoji ?? '🗺️'

  // El nombre/emoji en vivo (meta del Y.Doc) lo mantiene el servidor: lo carga desde la base al
  // abrir la sala y lo actualiza con cada PATCH. El cliente no lo "corrige" con el resumen de la
  // API (podría ser más viejo que un renombre recién hecho por otra persona).

  useEffect(() => {
    const prev = document.title
    document.title = `${emoji} ${name} · Walden`
    return () => {
      document.title = prev
    }
  }, [name, emoji])

  if (load.status === 'notfound') {
    return (
      <FullScreenMessage
        icon={<SearchX size={24} />}
        title="No encontramos esta pizarra"
        text="Puede que la hayan eliminado o que el enlace esté mal escrito."
        action={
          <Button variant="primary" icon={ArrowLeft} onClick={() => navigate('/')}>
            Volver al tablero
          </Button>
        }
      />
    )
  }

  if (load.status === 'error') {
    return (
      <FullScreenMessage
        icon={<RefreshCw size={22} />}
        title="No pudimos abrir la pizarra"
        text={load.message}
        action={
          <div className="flex gap-2">
            <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate('/')}>
              Volver
            </Button>
            <Button variant="primary" icon={RefreshCw} onClick={() => setAttempt((a) => a + 1)}>
              Reintentar
            </Button>
          </div>
        }
      />
    )
  }

  if (load.status === 'loading' || !user || !y.board || !summary) {
    return <BoardLoading />
  }

  return (
    <div className="wz-board">
      <ReactFlowProvider>
        <CanvasUiProvider>
          <BoardProvider
            boardId={boardId}
            boardName={name}
            boardEmoji={emoji}
            summary={summary}
            yboard={y.board}
            syncStatus={y.status}
            synced={y.synced}
            me={user}
            users={users}
            usersById={usersById}
          >
            <BoardShell y={y} me={user} />
          </BoardProvider>
        </CanvasUiProvider>
      </ReactFlowProvider>
    </div>
  )
}

export default BoardPage

/**
 * Layout de la pizarra. No lee BoardContext (así no se re-renderiza entero cuando cambia la
 * presencia de otra persona): cada pieza se suscribe a lo que necesita.
 */
export function BoardShell({ y, me }: { y: YBoardState; me: PublicUser }) {
  const ui = useCanvasUi()
  const presenting = ui.presenting != null
  // Pizarra eliminada / sesión vencida: nada de atajos detrás del aviso (no se sincronizarían).
  const blocked = y.problem === 'deleted' || y.problem === 'expired'
  useShortcuts(!presenting && !blocked, !blocked)

  return (
    <>
      {/*
        El orden del DOM es el orden del Tab: primero la barra superior, los avisos y el dock,
        después el lienzo (cada nodo y conexión es una parada de Tab) y los paneles. Todo está
        posicionado con z-index explícito, así que lo visual no cambia. F6 salta entre regiones.
      */}
      <TopBar />
      <div className="wz-banners" aria-live="polite">
        <WidgetErrorBoundary label="el estado de la conexión" variant="inline" resetKey={`${y.status}:${y.problem}`}>
          <ConnectionBanner status={y.status} synced={y.synced} everConnected={y.everConnected} problem={y.problem} />
        </WidgetErrorBoundary>
        <WidgetErrorBoundary label="el aviso de presencia" variant="inline">
          <PresenceBanner />
        </WidgetErrorBoundary>
      </div>

      <AnimatePresence>
        {!presenting ? (
          <motion.div
            key="dock"
            className="wz-dock-wrap"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <Toolbar />
          </motion.div>
        ) : null}
      </AnimatePresence>

      <Canvas presenting={presenting} />
      <InitialFit synced={y.synced} />
      <EmptyBoard synced={y.synced} />

      <AnimatePresence>
        {!y.synced && !y.problem ? (
          <motion.div
            key="sync"
            className="wz-syncing"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            role="status"
            aria-live="polite"
          >
            <Spinner size={18} />
            <span>Sincronizando la pizarra…</span>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {!presenting && !ui.historyOpen ? <Inspector /> : null}
      <HistoryPanel />
      <Presentation />

      <QuickAddMenu />
      <ContextMenu />
      <CommandPalette />
      <ShortcutsHelp />
      <ImportDialog />
      {y.synced ? <WelcomeTip name={me.displayName} /> : null}
    </>
  )
}

function FullScreenMessage({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode
  title: string
  text: string
  action: ReactNode
}) {
  return (
    <div className="wz-board flex items-center justify-center bg-aurora p-4">
      <div className="bg-dots pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass relative w-full max-w-md rounded-2xl p-8 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_16%,transparent)] text-brand">
          {icon}
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight text-fg">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
        <div className="mt-6 flex justify-center">{action}</div>
      </motion.div>
    </div>
  )
}
