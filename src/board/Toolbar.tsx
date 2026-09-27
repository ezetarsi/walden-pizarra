/**
 * Dock inferior: herramientas (mano / selección), crear elementos (clic o arrastrar
 * al lienzo) y tipo de conexión para las nuevas flechas.
 */
import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type RefObject } from 'react'
import { ChevronUp, Hand, MousePointer2 } from 'lucide-react'
import type { EdgeKind, NoteVariant } from '@shared/types'
import { KIND_DEFAULT_ACCENT, NOTE_VARIANT_ACCENT } from '@shared/defaults'
import { IconButton, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/ui'
import { cn } from '@/lib/cn'
import { ACCENT_HEX, EDGE_KIND_META, EDGE_KIND_ORDER, KIND_META, KIND_ORDER, VARIANT_META } from './catalog'
import { useBoard } from './BoardContext'
import { DND_MIME, useCanvasUi, type CreateSpec } from './canvasUi'
import { useCommands } from './useCommands'

const VARIANT_ORDER: NoteVariant[] = ['idea', 'pregunta', 'problema', 'decision', 'dato']

function setDragData(e: DragEvent, spec: CreateSpec) {
  e.dataTransfer.setData(DND_MIME, JSON.stringify(spec))
  e.dataTransfer.effectAllowed = 'copy'
}

export function Toolbar() {
  const ui = useCanvasUi()
  const cmd = useCommands()
  const navRef = useRef<HTMLElement>(null)
  useOverflowCue(navRef)

  return (
    <nav ref={navRef} className="wz-dock glass" aria-label="Herramientas">
      <div className="flex items-center gap-0.5" role="group" aria-label="Modo del puntero">
        <IconButton
          icon={Hand}
          label="Mano: arrastrá para moverte (Shift + arrastrar selecciona)"
          shortcut="H"
          size="md"
          active={ui.tool === 'mano'}
          onClick={() => ui.setTool('mano')}
        />
        <IconButton
          icon={MousePointer2}
          label="Selección: arrastrá para seleccionar (Espacio + arrastrar mueve la vista)"
          shortcut="V"
          size="md"
          active={ui.tool === 'seleccion'}
          onClick={() => ui.setTool('seleccion')}
        />
      </div>

      <span className="wz-dock-sep" aria-hidden="true" />

      <div className="flex items-center gap-0.5" role="group" aria-label="Crear elementos">
        {KIND_ORDER.map((kind) =>
          kind === 'note' ? (
            <NoteButtons key={kind} onCreate={(spec) => cmd.createNode(spec)} />
          ) : (
            <CreateButton key={kind} spec={{ kind }} onCreate={(spec) => cmd.createNode(spec)} />
          ),
        )}
      </div>

      <span className="wz-dock-sep" aria-hidden="true" />

      <EdgeKindPicker />
    </nav>
  )
}

function CreateButton({ spec, onCreate, className }: { spec: CreateSpec; onCreate: (s: CreateSpec) => void; className?: string }) {
  const meta = KIND_META[spec.kind]
  const Icon = meta.icon
  const accent = ACCENT_HEX[KIND_DEFAULT_ACCENT[spec.kind]]
  return (
    <Tooltip
      content={
        <span className="flex flex-col gap-0.5">
          <span>{meta.label}</span>
          <span className="max-w-[220px] font-normal text-white/60">{meta.hint}. Clic o arrastrá al lienzo.</span>
        </span>
      }
      shortcut={meta.shortcut}
    >
      <button
        type="button"
        draggable
        onDragStart={(e) => setDragData(e, spec)}
        onClick={() => onCreate(spec)}
        aria-label={`Crear ${meta.label.toLowerCase()} (${meta.shortcut})`}
        className={cn('wz-dock-btn', className)}
        style={{ '--k': accent } as CSSProperties}
      >
        <Icon size={19} strokeWidth={1.9} />
      </button>
    </Tooltip>
  )
}

/**
 * En pantallas angostas el dock se desplaza de costado (sin barra visible): marcamos si hay
 * más contenido a la izquierda/derecha para mostrar un degradé que lo insinúe.
 */
function useOverflowCue(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const max = el.scrollWidth - el.clientWidth
      el.dataset.overflowStart = String(max > 1 && el.scrollLeft > 1)
      el.dataset.overflowEnd = String(max > 1 && el.scrollLeft < max - 1)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [ref])
}

function NoteButtons({ onCreate }: { onCreate: (s: CreateSpec) => void }) {
  const [open, setOpen] = useState(false)
  // Mientras se arrastra una variante, el menú queda montado (si se desmonta el botón en pleno
  // dragstart, Chrome cancela el arrastre) pero invisible; se cierra al terminar.
  const [dragging, setDragging] = useState(false)
  return (
    <div className="flex items-center">
      <CreateButton spec={{ kind: 'note', variant: 'idea' }} onCreate={onCreate} className="rounded-r-md" />
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip content="Tipos de nota">
          <PopoverTrigger asChild>
            <button type="button" className="wz-dock-caret" aria-label="Elegir tipo de nota">
              <ChevronUp size={13} />
            </button>
          </PopoverTrigger>
        </Tooltip>
        <PopoverContent
          side="top"
          sideOffset={14}
          className={cn('w-[240px] p-1.5 transition-opacity duration-100', dragging && 'pointer-events-none opacity-0')}
        >
          <p className="px-2 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-wider text-subtle">Notas</p>
          {VARIANT_ORDER.map((v) => {
            const meta = VARIANT_META[v]
            const Icon = meta.icon
            const color = ACCENT_HEX[NOTE_VARIANT_ACCENT[v]]
            return (
              <button
                key={v}
                type="button"
                draggable
                onDragStart={(e) => {
                  setDragData(e, { kind: 'note', variant: v })
                  // Después del dragstart (el navegador ya tomó la imagen del arrastre).
                  requestAnimationFrame(() => setDragging(true))
                }}
                onDragEnd={() => {
                  setDragging(false)
                  setOpen(false)
                }}
                onClick={() => {
                  onCreate({ kind: 'note', variant: v })
                  setOpen(false)
                }}
                className="flex h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm text-fg transition-colors hover:bg-surface-2 focus-visible:bg-surface-2"
              >
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-lg"
                  style={{ background: `color-mix(in oklab, ${color} 20%, transparent)`, color }}
                >
                  <Icon size={15} />
                </span>
                <span className="flex-1">{meta.label}</span>
              </button>
            )
          })}
        </PopoverContent>
      </Popover>
    </div>
  )
}

/** Vista previa de la línea de un tipo de conexión. */
export function EdgeKindPreview({ kind, width = 44 }: { kind: EdgeKind; width?: number }) {
  const meta = EDGE_KIND_META[kind]
  const color = ACCENT_HEX[meta.accent]
  const h = 12
  const y = h / 2
  return (
    <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`} aria-hidden="true" className="shrink-0 overflow-visible">
      <line
        x1={meta.bidirectional ? 5 : 1}
        y1={y}
        x2={meta.arrow ? width - 6 : width - 1}
        y2={y}
        stroke={color}
        strokeWidth={2.2}
        strokeDasharray={meta.dash || undefined}
        strokeLinecap="round"
      />
      {meta.arrow ? <path d={`M${width - 7} ${y - 4.5} L${width} ${y} L${width - 7} ${y + 4.5} Z`} fill={color} /> : null}
      {meta.bidirectional ? <path d={`M7 ${y - 4.5} L0 ${y} L7 ${y + 4.5} Z`} fill={color} /> : null}
      {meta.animated ? <circle r={2.2} cy={y} cx={width / 2} fill="white" className="wz-edge-preview-dot" /> : null}
    </svg>
  )
}

function EdgeKindPicker() {
  const { edgeKindForNew, setEdgeKindForNew } = useBoard()
  const [open, setOpen] = useState(false)
  const current = EDGE_KIND_META[edgeKindForNew]
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content="Tipo de conexión para las flechas nuevas">
        <PopoverTrigger asChild>
          <button type="button" className="wz-edgekind-btn" aria-label={`Tipo de conexión: ${current.label}. Cambiar`}>
            <EdgeKindPreview kind={edgeKindForNew} width={34} />
            <span className="hidden text-[13px] font-medium text-fg xl:inline">{current.label}</span>
            <ChevronUp size={13} className="text-subtle" />
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent side="top" align="end" sideOffset={14} className="w-[300px] p-1.5">
        <p className="px-2 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-wider text-subtle">Conexiones nuevas</p>
        <div role="radiogroup" aria-label="Tipo de conexión">
          {EDGE_KIND_ORDER.map((k) => {
            const meta = EDGE_KIND_META[k]
            const active = k === edgeKindForNew
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setEdgeKindForNew(k)
                  setOpen(false)
                }}
                className={cn(
                  'flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-2 focus-visible:bg-surface-2',
                  active && 'bg-[color-mix(in_oklab,var(--brand)_12%,transparent)]',
                )}
              >
                <span className="mt-1.5">
                  <EdgeKindPreview kind={k} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-fg">{meta.label}</span>
                  <span className="block text-xs leading-snug text-muted">{meta.hint}</span>
                </span>
              </button>
            )
          })}
        </div>
        <p className="px-2 pb-1 pt-2 text-[11px] leading-snug text-subtle">
          Tip: arrastrá desde los puntitos de un elemento. Si soltás en el vacío, elegís qué crear ahí.
        </p>
      </PopoverContent>
    </Popover>
  )
}
