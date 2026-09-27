/**
 * Menú rápido que aparece al soltar una conexión en el vacío: elegís qué crear
 * y queda conectado al elemento de origen.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { motion } from 'motion/react'
import { useReactFlow } from '@xyflow/react'
import type { HandleId, XY } from '@shared/types'
import { DEFAULT_NODE_SIZE, NOTE_VARIANT_ACCENT, KIND_DEFAULT_ACCENT } from '@shared/defaults'
import { ACCENT_HEX, KIND_META, VARIANT_META } from './catalog'
import { useCanvasUi, type CreateSpec } from './canvasUi'
import { useCommands } from './useCommands'

type Option = { spec: CreateSpec; label: string; icon: typeof KIND_META.system.icon; color: string }

const OPTIONS: Option[] = [
  { spec: { kind: 'system' }, label: 'Sistema', icon: KIND_META.system.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.system] },
  ...(['idea', 'pregunta', 'problema', 'decision', 'dato'] as const).map((v) => ({
    spec: { kind: 'note' as const, variant: v },
    label: VARIANT_META[v].label,
    icon: VARIANT_META[v].icon,
    color: ACCENT_HEX[NOTE_VARIANT_ACCENT[v]],
  })),
  { spec: { kind: 'module' }, label: 'Módulo', icon: KIND_META.module.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.module] },
  { spec: { kind: 'actor' }, label: 'Persona', icon: KIND_META.actor.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.actor] },
  { spec: { kind: 'text' }, label: 'Texto', icon: KIND_META.text.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.text] },
]

const OPPOSITE: Record<HandleId, HandleId> = { t: 'b', r: 'l', b: 't', l: 'r' }

function isHandleId(v: string | null): v is HandleId {
  return v === 't' || v === 'r' || v === 'b' || v === 'l'
}

export function QuickAddMenu() {
  const { quickAdd, setQuickAdd } = useCanvasUi()
  if (!quickAdd) return null
  return <QuickAddInner key={`${quickAdd.screen.x}:${quickAdd.screen.y}`} onClose={() => setQuickAdd(null)} />
}

function QuickAddInner({ onClose }: { onClose: () => void }) {
  const { quickAdd } = useCanvasUi()
  const cmd = useCommands()
  const rf = useReactFlow()
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<XY | null>(null)

  // Posición dentro de la ventana.
  useLayoutEffect(() => {
    if (!quickAdd || !boxRef.current) return
    const r = boxRef.current.getBoundingClientRect()
    const x = Math.min(quickAdd.screen.x + 8, window.innerWidth - r.width - 12)
    const y = Math.min(quickAdd.screen.y + 8, window.innerHeight - r.height - 12)
    setPos({ x: Math.max(12, x), y: Math.max(12, y) })
  }, [quickAdd])

  useEffect(() => {
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[active]?.focus()
  }, [active, pos])

  // Cerrar con clic afuera.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) onClose()
    }
    const t = setTimeout(() => window.addEventListener('pointerdown', onDown), 0)
    return () => {
      clearTimeout(t)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [onClose])

  if (!quickAdd) return null

  const create = (opt: Option) => {
    const { flow, from } = quickAdd
    const size = DEFAULT_NODE_SIZE[opt.spec.kind]
    let center = flow
    let targetHandle: HandleId | null = null
    if (from) {
      // Dirección real del gesto: desde el centro del nodo de origen hacia el punto soltado.
      const src = rf.getInternalNode(from.nodeId)
      let dir: HandleId = isHandleId(from.handleId) ? from.handleId : 'r'
      if (src) {
        const cx = src.internals.positionAbsolute.x + (src.measured.width ?? 0) / 2
        const cy = src.internals.positionAbsolute.y + (src.measured.height ?? 0) / 2
        const dx = flow.x - cx
        const dy = flow.y - cy
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : dy > 0 ? 'b' : 't'
      }
      targetHandle = OPPOSITE[dir]
      const gap = 8
      if (dir === 'r') center = { x: flow.x + size.w / 2 + gap, y: flow.y }
      else if (dir === 'l') center = { x: flow.x - size.w / 2 - gap, y: flow.y }
      else if (dir === 'b') center = { x: flow.x, y: flow.y + size.h / 2 + gap }
      else center = { x: flow.x, y: flow.y - size.h / 2 - gap }
    }
    // Nodo + conexión en una sola transacción: un Ctrl+Z deshace los dos.
    cmd.createNode(opt.spec, center, from ? { connectFrom: { nodeId: from.nodeId, handleId: from.handleId, targetHandle } } : {})
    onClose()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % OPTIONS.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a - 1 + OPTIONS.length) % OPTIONS.length)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    } else if (/^[1-9]$/.test(e.key)) {
      const opt = OPTIONS[Number(e.key) - 1]
      if (opt) {
        e.preventDefault()
        create(opt)
      }
    }
  }

  return (
    <motion.div
      ref={boxRef}
      role="menu"
      aria-label={quickAdd.from ? 'Crear y conectar' : 'Crear'}
      initial={{ opacity: 0, scale: 0.96, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      className="wz-quickadd glass"
      style={{ left: pos?.x ?? quickAdd.screen.x, top: pos?.y ?? quickAdd.screen.y, visibility: pos ? 'visible' : 'hidden' }}
      onKeyDown={onKeyDown}
    >
      <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-wider text-subtle">
        {quickAdd.from ? 'Crear y conectar' : 'Crear acá'}
      </p>
      <div ref={listRef} className="flex flex-col">
        {OPTIONS.map((opt, i) => {
          const Icon = opt.icon
          return (
            <button
              key={`${opt.spec.kind}-${opt.spec.variant ?? ''}`}
              type="button"
              role="menuitem"
              tabIndex={i === active ? 0 : -1}
              onMouseEnter={() => setActive(i)}
              onClick={() => create(opt)}
              className="wz-quickadd-item"
              data-active={i === active || undefined}
            >
              <span className="wz-quickadd-icon" style={{ color: opt.color, background: `color-mix(in oklab, ${opt.color} 18%, transparent)` }}>
                <Icon size={14} />
              </span>
              <span className="flex-1 text-left">{opt.label}</span>
              <kbd className="font-mono text-[10.5px] text-subtle">{i + 1}</kbd>
            </button>
          )
        })}
      </div>
    </motion.div>
  )
}
