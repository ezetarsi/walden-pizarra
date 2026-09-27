/**
 * Paleta de comandos (Ctrl/⌘+K): crear, ir a un elemento por su título, vista,
 * exportar, presentar, historial, volver.
 */
import { useMemo, useState, type ReactNode } from 'react'
import * as D from '@radix-ui/react-dialog'
import { Command } from 'cmdk'
import { WidgetErrorBoundary } from '@/components/ErrorBoundary'
import {
  ArrowLeft,
  Braces,
  FileUp,
  Grid3x3,
  ImageDown,
  Keyboard,
  Map as MapIcon,
  Maximize,
  Moon,
  Play,
  RotateCcwClock,
  Save,
  Search,
  Sun,
  WandSparkles,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react'
import { KIND_DEFAULT_ACCENT, NOTE_VARIANT_ACCENT } from '@shared/defaults'
import type { NodeKind, NoteVariant } from '@shared/types'
import { Kbd } from '@/ui'
import { useTheme } from '@/lib/theme'
import { ACCENT_HEX, ICONS, KIND_META, KIND_ORDER, VARIANT_META } from './catalog'
import { useBoard } from './BoardContext'
import { useBoardInternals } from './internals'
import { useCanvasUi, type CreateSpec } from './canvasUi'
import { useCommands } from './useCommands'
import { useFlowSelector } from './useFlowBinding'
import type { WFlowNode } from './flowTypes'
import { MOD } from './utils'
import { accentHexOf, maybeKey, str } from './nodes/safe'

const VARIANTS: NoteVariant[] = ['idea', 'pregunta', 'problema', 'decision', 'dato']

/** Normaliza para buscar: minúsculas y sin tildes. */
function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * Filtro de la paleta: coincidencias por texto (no "difusas" letra por letra, que confunden).
 * Título que empieza igual > palabra que empieza igual > contiene > coincide en palabras clave.
 */
function paletteFilter(value: string, search: string, keywords?: string[]): number {
  const q = norm(search.trim())
  if (!q) return 1
  const v = norm(value)
  if (v.startsWith(q)) return 1
  if (v.includes(' ' + q)) return 0.85
  if (v.includes(q)) return 0.7
  const terms = q.split(/\s+/)
  if (terms.length > 1 && terms.every((t) => v.includes(t))) return 0.6
  const kw = norm((keywords ?? []).join(' '))
  if (kw.includes(q)) return 0.4
  if (terms.length > 1 && terms.every((t) => kw.includes(t) || v.includes(t))) return 0.3
  return 0
}

type NodeEntry = { id: string; title: string; kind: NodeKind; description: string; color: string; icon: LucideIcon }

/**
 * Entrada de la paleta para un nodo. Los datos vienen del documento compartido (plantillas,
 * importaciones, versiones viejas): se leen de forma defensiva para que un nodo raro no rompa
 * la paleta de todos.
 */
function toEntry(n: WFlowNode): NodeEntry {
  const kind = maybeKey(KIND_META, n.type) ?? 'note'
  const data = (n.data ?? {}) as unknown as Record<string, unknown>
  const iconKey = kind === 'system' || kind === 'module' ? maybeKey(ICONS, data.icon) : undefined
  return {
    id: n.id,
    title: str(data.title).trim() || 'Sin título',
    kind,
    description: str(data.description).slice(0, 140),
    color: accentHexOf(n.data),
    icon: iconKey ? ICONS[iconKey] : KIND_META[kind].icon,
  }
}

export function CommandPalette() {
  const { paletteOpen, setPaletteOpen } = useCanvasUi()
  return (
    <D.Root open={paletteOpen} onOpenChange={setPaletteOpen}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[900] animate-fade-in bg-black/40 backdrop-blur-[2px]" />
        <D.Content
          className="wz-palette glass fixed left-1/2 top-[14vh] z-[901] w-[calc(100vw-2rem)] max-w-[640px] -translate-x-1/2 animate-pop-in overflow-hidden rounded-2xl bg-surface-solid p-0 focus:outline-none"
          aria-describedby={undefined}
        >
          <D.Title className="sr-only">Buscar y comandos</D.Title>
          {paletteOpen ? (
            // El diálogo queda afuera del límite: Esc y el clic afuera siguen cerrándolo.
            <WidgetErrorBoundary label="la paleta de comandos" className="m-3">
              <PaletteBody onDone={() => setPaletteOpen(false)} />
            </WidgetErrorBoundary>
          ) : null}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

function PaletteBody({ onDone }: { onDone: () => void }) {
  const cmd = useCommands()
  const ui = useCanvasUi()
  const { actions } = useBoard()
  const { binding } = useBoardInternals()
  const { theme } = useTheme()
  const [search, setSearch] = useState('')

  // Lista de nodos (solo se recalcula si cambian títulos/tipos, no posiciones).
  const nodes = useFlowSelector(
    binding,
    (s) => s.nodes,
    (a, b) => a.length === b.length && a.every((n, i) => n.data === b[i]?.data),
  )
  const entries = useMemo<NodeEntry[]>(
    () =>
      nodes.map(toEntry).sort((a, b) => a.title.localeCompare(b.title, 'es')),
    [nodes],
  )

  const run = (fn: () => void) => () => {
    onDone()
    // Dejamos que el diálogo se cierre antes (foco, animación).
    requestAnimationFrame(fn)
  }

  const create = (spec: CreateSpec) => run(() => cmd.createNode(spec))

  return (
    <Command label="Buscar y comandos" loop filter={paletteFilter} className="flex max-h-[min(70vh,560px)] flex-col">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search size={18} className="shrink-0 text-subtle" />
        <Command.Input
          value={search}
          onValueChange={setSearch}
          autoFocus
          placeholder="Buscá un elemento o escribí un comando…"
          className="h-14 w-full bg-transparent text-[15px] text-fg outline-none placeholder:text-subtle"
        />
        <Kbd>Esc</Kbd>
      </div>
      <Command.List className="wz-palette-list overflow-y-auto overscroll-contain p-2">
        <Command.Empty className="px-3 py-10 text-center text-sm text-muted">
          No encontramos nada con “{search}”. Probá con otra palabra.
        </Command.Empty>

        {entries.length ? (
          <Group heading="Ir a…">
            {entries.map((e) => {
              const Icon = e.icon
              const kindLabel = KIND_META[e.kind].label
              return (
                <Command.Item
                  key={e.id}
                  value={`${e.title} ${e.id}`}
                  keywords={[kindLabel, e.description]}
                  onSelect={run(() => {
                    actions.selectNodes([e.id])
                    actions.focusNodes([e.id])
                  })}
                  className="wz-palette-item"
                >
                  <span className="wz-palette-icon" style={{ color: e.color, background: `color-mix(in oklab, ${e.color} 18%, transparent)` }}>
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-fg">{e.title}</span>
                    {e.description ? <span className="block truncate text-xs text-subtle">{e.description}</span> : null}
                  </span>
                  <span className="text-xs text-subtle">{kindLabel}</span>
                </Command.Item>
              )
            })}
          </Group>
        ) : null}

        <Group heading="Crear">
          {KIND_ORDER.filter((k) => k !== 'note').map((k) => {
            const meta = KIND_META[k]
            const color = ACCENT_HEX[KIND_DEFAULT_ACCENT[k]]
            return (
              <Action key={k} icon={meta.icon} color={color} label={`Crear ${meta.label.toLowerCase()}`} hint={meta.hint} shortcut={meta.shortcut} onSelect={create({ kind: k })} />
            )
          })}
          {VARIANTS.map((v) => (
            <Action
              key={v}
              icon={VARIANT_META[v].icon}
              color={ACCENT_HEX[NOTE_VARIANT_ACCENT[v]]}
              label={`Crear nota: ${VARIANT_META[v].label.toLowerCase()}`}
              shortcut={v === 'idea' ? 'N' : undefined}
              onSelect={create({ kind: 'note', variant: v })}
            />
          ))}
        </Group>

        <Group heading="Vista">
          <Action icon={Maximize} label="Ajustar a la pantalla" shortcut="⇧1" onSelect={run(cmd.fitAll)} />
          <Action icon={ZoomIn} label="Acercar" onSelect={run(cmd.zoomIn)} />
          <Action icon={ZoomOut} label="Alejar" onSelect={run(cmd.zoomOut)} />
          <Action icon={WandSparkles} label="Auto-ordenar" hint="Ordena de izquierda a derecha según las conexiones" onSelect={run(cmd.autoLayout)} />
          <Action icon={MapIcon} label={ui.showMinimap ? 'Ocultar minimapa' : 'Mostrar minimapa'} onSelect={run(cmd.toggleMinimap)} />
          <Action icon={Grid3x3} label={ui.snapToGrid ? 'Desactivar ajuste a grilla' : 'Ajustar a la grilla'} onSelect={run(cmd.toggleSnap)} />
          <Action icon={theme === 'dark' ? Sun : Moon} label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'} onSelect={run(cmd.toggleTheme)} />
        </Group>

        <Group heading="Pizarra">
          <Action icon={Play} label="Presentar" hint="Recorre las zonas en orden" onSelect={run(cmd.startPresentation)} />
          <Action icon={RotateCcwClock} label="Historial de versiones" onSelect={run(cmd.openHistory)} />
          <Action icon={Save} label="Guardar versión ahora" onSelect={run(() => void cmd.saveVersion())} />
          <Action icon={ImageDown} label="Exportar imagen (PNG)" onSelect={run(() => void cmd.exportPng())} />
          <Action icon={Braces} label="Exportar archivo (JSON)" onSelect={run(cmd.exportJson)} />
          <Action icon={FileUp} label="Importar archivo (JSON)" onSelect={run(cmd.openImport)} />
          <Action icon={Keyboard} label="Atajos de teclado" shortcut="?" onSelect={run(cmd.openShortcuts)} />
        </Group>

        <Group heading="Navegación">
          <Action icon={ArrowLeft} label="Volver al tablero de pizarras" onSelect={run(cmd.goBack)} />
        </Group>
      </Command.List>
      <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-subtle">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> moverte
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>Enter</Kbd> elegir
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <Kbd>{MOD}K</Kbd> abrir/cerrar
        </span>
      </div>
    </Command>
  )
}

function Group({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <Command.Group heading={heading} className="wz-palette-group">
      {children}
    </Command.Group>
  )
}

function Action({
  icon: Icon,
  label,
  hint,
  shortcut,
  color,
  onSelect,
}: {
  icon: LucideIcon
  label: string
  hint?: string
  shortcut?: string
  color?: string
  onSelect: () => void
}) {
  return (
    <Command.Item value={label} keywords={hint ? [hint] : undefined} onSelect={onSelect} className="wz-palette-item">
      <span
        className="wz-palette-icon"
        style={color ? { color, background: `color-mix(in oklab, ${color} 18%, transparent)` } : undefined}
      >
        <Icon size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-fg">{label}</span>
        {hint ? <span className="block truncate text-xs text-subtle">{hint}</span> : null}
      </span>
      {shortcut ? <Kbd>{shortcut}</Kbd> : null}
    </Command.Item>
  )
}
