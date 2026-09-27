/**
 * Barra superior flotante: volver, emoji + nombre editable en vivo, estado de
 * sincronización, presencia, deshacer/rehacer, buscar, presentar, historial y menú.
 */
import { WidgetErrorBoundary } from '@/components/ErrorBoundary'
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { Link } from 'wouter'
import { toast } from 'sonner'
import {
  Braces,
  Ellipsis,
  FileUp,
  Grid3x3,
  ImageDown,
  Keyboard,
  Map as MapIcon,
  Maximize,
  Moon,
  Play,
  Redo2,
  RotateCcwClock,
  Search,
  Sun,
  Undo2,
  WandSparkles,
} from 'lucide-react'
import {
  Button,
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
  DropdownTrigger,
  IconButton,
  Kbd,
  LogoMark,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
} from '@/ui'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { useTheme } from '@/lib/theme'
import { useBoard } from './BoardContext'
import { useBoardInternals } from './internals'
import { useCanvasUi } from './canvasUi'
import { useCommands } from './useCommands'
import { PresenceAvatars } from './presence/PresenceAvatars'
import { MOD } from './utils'

const EMOJIS = ['🗺️', '🌐', '💡', '🚀', '🧭', '🏗️', '📦', '🏬', '🛒', '🚚', '🧾', '💳', '📊', '🔄', '⚙️', '🧩', '🎯', '📌', '🗂️', '🤝', '🔥', '✨', '🧠', '🌱']

export function TopBar() {
  const board = useBoard()
  const { boardEmoji } = useBoardInternals()
  const narrow = useNarrow()
  const ui = useCanvasUi()
  const cmd = useCommands()
  const { theme } = useTheme()

  // Renombrar / cambiar emoji: lo guarda la API y el servidor lo publica en vivo a todos (meta
  // del Y.Doc). Mientras tanto mostramos el valor nuevo solo acá; si falla, vuelve el anterior
  // (no escribimos el meta compartido antes de que el cambio esté validado y guardado).
  const [pending, setPending] = useState<MetaPatch | null>(null)
  const seq = useRef(0)
  const liveName = board.boardName
  useEffect(() => {
    if (!pending) return
    const nameOk = pending.name === undefined || pending.name === liveName
    const emojiOk = pending.emoji === undefined || pending.emoji === boardEmoji
    if (nameOk && emojiOk) setPending(null)
  }, [pending, liveName, boardEmoji])

  const setMeta = async (patch: MetaPatch) => {
    const mine = ++seq.current
    setPending((p) => ({ ...(p ?? {}), ...patch }))
    try {
      await api.updateBoard(board.boardId, patch)
      // Por si la actualización en vivo no llega (sala recién cerrada, reconexión…).
      setTimeout(() => {
        if (seq.current === mine) setPending(null)
      }, 5000)
    } catch (err) {
      if (seq.current === mine) setPending(null)
      toast.error('No se pudo guardar el cambio', { description: err instanceof Error ? err.message : undefined })
    }
  }
  const shownName = pending?.name ?? liveName
  const shownEmoji = pending?.emoji ?? boardEmoji

  return (
    <header className="wz-topbar glass" aria-label="Barra de la pizarra">
      <Tooltip content="Volver al tablero" side="bottom">
        <Link href="/" className="wz-topbar-back" aria-label="Volver al tablero">
          <LogoMark size={30} />
        </Link>
      </Tooltip>
      <span className="wz-divider" aria-hidden="true" />

      <EmojiPicker value={shownEmoji} onChange={(emoji) => void setMeta({ emoji })} />
      <BoardName value={shownName} onCommit={(name) => void setMeta({ name })} />
      <SyncPill status={board.syncStatus} synced={board.synced} />

      <div className="wz-topbar-spacer flex-1" />

      <div className="hidden sm:flex">
        <WidgetErrorBoundary label="los avatares de presencia" variant="hidden">
          <PresenceAvatars me={board.me} />
        </WidgetErrorBoundary>
      </div>
      <span className="wz-divider hidden sm:block" aria-hidden="true" />

      <div className="flex items-center gap-0.5">
        <IconButton icon={Undo2} label="Deshacer" shortcut={`${MOD}+Z`} tooltipSide="bottom" disabled={!board.canUndo} onClick={cmd.undo} />
        <span className="wz-topbar-redo">
          <IconButton icon={Redo2} label="Rehacer" shortcut={`${MOD}+⇧+Z`} tooltipSide="bottom" disabled={!board.canRedo} onClick={cmd.redo} />
        </span>
      </div>

      <Tooltip content="Buscar y comandos" shortcut={`${MOD}+K`} side="bottom">
        <button type="button" className="wz-search-btn" onClick={cmd.openPalette} aria-label="Buscar y comandos">
          <Search size={15} />
          <span className="hidden lg:inline">Buscar…</span>
          <Kbd className="hidden lg:inline-flex">{MOD}K</Kbd>
        </button>
      </Tooltip>

      <Button
        variant={ui.presenting != null ? 'secondary' : 'primary'}
        size="sm"
        icon={Play}
        onClick={ui.presenting != null ? () => ui.setPresenting(null) : cmd.startPresentation}
        className="hidden sm:inline-flex"
      >
        {ui.presenting != null ? 'Salir' : 'Presentar'}
      </Button>

      <IconButton
        icon={RotateCcwClock}
        label="Historial de versiones"
        tooltipSide="bottom"
        active={ui.historyOpen}
        onClick={cmd.toggleHistory}
      />

      <Dropdown>
        <Tooltip content="Más opciones" side="bottom">
          <DropdownTrigger asChild>
            <button type="button" className="wz-icon-btn" aria-label="Más opciones">
              <Ellipsis size={18} />
            </button>
          </DropdownTrigger>
        </Tooltip>
        <DropdownContent className="min-w-[250px]">
          {/* En pantallas chicas "Rehacer" y "Presentar" no entran en la barra: viven acá. */}
          {narrow ? (
            <>
              <DropdownItem icon={Redo2} disabled={!board.canRedo} onSelect={cmd.redo}>
                Rehacer
              </DropdownItem>
              <DropdownItem icon={Play} onSelect={ui.presenting != null ? () => ui.setPresenting(null) : cmd.startPresentation}>
                {ui.presenting != null ? 'Salir de la presentación' : 'Presentar'}
              </DropdownItem>
              <DropdownSeparator />
            </>
          ) : null}
          <DropdownLabel>Exportar e importar</DropdownLabel>
          <DropdownItem icon={ImageDown} onSelect={() => void cmd.exportPng()}>
            Exportar imagen (PNG)
          </DropdownItem>
          <DropdownItem icon={Braces} onSelect={cmd.exportJson}>
            Exportar archivo (JSON)
          </DropdownItem>
          <DropdownItem icon={FileUp} onSelect={cmd.openImport}>
            Importar archivo (JSON)…
          </DropdownItem>
          <DropdownSeparator />
          <DropdownLabel>Vista</DropdownLabel>
          <DropdownItem icon={WandSparkles} onSelect={cmd.autoLayout}>
            Auto-ordenar
          </DropdownItem>
          <DropdownItem icon={Maximize} shortcut="⇧1" onSelect={cmd.fitAll}>
            Ajustar a la pantalla
          </DropdownItem>
          <DropdownItem icon={MapIcon} onSelect={cmd.toggleMinimap}>
            {ui.showMinimap ? 'Ocultar minimapa' : 'Mostrar minimapa'}
          </DropdownItem>
          <DropdownItem icon={Grid3x3} onSelect={cmd.toggleSnap}>
            {ui.snapToGrid ? 'Desactivar ajuste a grilla' : 'Ajustar a la grilla'}
          </DropdownItem>
          <DropdownSeparator />
          <DropdownItem icon={Keyboard} shortcut="?" onSelect={cmd.openShortcuts}>
            Atajos de teclado
          </DropdownItem>
          <DropdownItem icon={theme === 'dark' ? Sun : Moon} onSelect={cmd.toggleTheme}>
            {theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
          </DropdownItem>
        </DropdownContent>
      </Dropdown>
    </header>
  )
}

type MetaPatch = { name?: string; emoji?: string }

const NARROW_QUERY = '(max-width: 639px)'

function subscribeNarrow(cb: () => void): () => void {
  const mq = window.matchMedia(NARROW_QUERY)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

/** true en pantallas chicas (mismo corte que `sm:` de Tailwind). */
function useNarrow(): boolean {
  return useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW_QUERY).matches)
}

// ───────────── Nombre editable ─────────────

function BoardName({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  useEffect(() => {
    if (editing) inputRef.current?.select()
  }, [editing])

  const commit = () => {
    const v = draft.trim().slice(0, 80)
    setEditing(false)
    if (v && v !== value) onCommit(v)
    else setDraft(value)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setDraft(value)
      setEditing(false)
    }
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        maxLength={80}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
        aria-label="Nombre de la pizarra"
        className="wz-name-input"
        style={{ width: `${Math.max(8, Math.min(40, draft.length + 2))}ch` }}
      />
    )
  }
  return (
    <Tooltip content="Clic para renombrar" side="bottom">
      <button type="button" className="wz-name" onClick={() => setEditing(true)} aria-label={`Renombrar pizarra: ${value}`}>
        <span className="truncate">{value}</span>
      </button>
    </Tooltip>
  )
}

// ───────────── Emoji ─────────────

function EmojiPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content="Cambiar emoji" side="bottom">
        <PopoverTrigger asChild>
          <button type="button" className="wz-emoji-btn" aria-label={`Emoji de la pizarra: ${value}. Cambiar`}>
            {value}
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="start" className="w-[248px] p-2">
        <div className="grid grid-cols-6 gap-1" role="listbox" aria-label="Elegí un emoji">
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              role="option"
              aria-selected={e === value}
              onClick={() => {
                onChange(e)
                setOpen(false)
              }}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-lg text-lg transition-all hover:scale-110 hover:bg-surface-2',
                e === value && 'bg-[color-mix(in_oklab,var(--brand)_18%,transparent)] ring-1 ring-[color-mix(in_oklab,var(--brand)_50%,transparent)]',
              )}
            >
              {e}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// ───────────── Estado de sincronización ─────────────

function SyncPill({ status, synced }: { status: 'connecting' | 'connected' | 'disconnected'; synced: boolean }) {
  const live = status === 'connected' && synced
  const label = live ? 'En vivo' : status === 'disconnected' || synced ? 'Reconectando…' : 'Conectando…'
  const hint = live
    ? 'Todo se guarda solo y se ve en tiempo real'
    : 'Podés seguir trabajando: tus cambios se sincronizan cuando vuelva la conexión (no cierres la pestaña)'
  return (
    <Tooltip content={hint} side="bottom">
      <span className={cn('wz-sync', live ? 'is-live' : 'is-waiting')} role="status" aria-live="polite">
        <span className="wz-sync-dot" aria-hidden="true" />
        <span className="hidden sm:inline">{label}</span>
      </span>
    </Tooltip>
  )
}
