/**
 * Modo presentación: recorre las zonas en orden (data.order, luego posición) con
 * un encuadre animado. Publica `presenting` en awareness para que los demás puedan seguir.
 */
import { useCallback, useEffect } from 'react'
import { useReactFlow } from '@xyflow/react'
import { motion } from 'motion/react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { IconButton, Kbd } from '@/ui'
import { cn } from '@/lib/cn'
import { useBoardInternals } from './internals'
import { useCanvasUi } from './canvasUi'
import { useFlowSelector } from './useFlowBinding'
import { sortZonesForPresentation } from './presentationOrder'
import type { WFlowNode } from './flowTypes'
import { inOverlay, isControlTarget, isTypingTarget, motionMs, overlayOpen } from './utils'
import { str } from './nodes/safe'

type Slide = { id: string; title: string }

function sameSlides(a: Slide[], b: Slide[]): boolean {
  return a.length === b.length && a.every((s, i) => s.id === b[i]?.id && s.title === b[i]?.title)
}

const toSlides = (nodes: WFlowNode[]): Slide[] =>
  sortZonesForPresentation(nodes).map((z) => ({ id: z.id, title: str(z.data.title).trim().slice(0, 120) || 'Zona sin título' }))

export function Presentation() {
  const { presenting, setPresenting } = useCanvasUi()
  if (presenting == null) return null
  return <PresentationInner index={presenting} setIndex={setPresenting} />
}

function PresentationInner({ index, setIndex }: { index: number; setIndex: (i: number | null) => void }) {
  const { binding, presence } = useBoardInternals()
  const rf = useReactFlow()
  const slides = useFlowSelector(binding, (s) => toSlides(s.nodes), sameSlides)
  const total = slides.length
  const current = slides[Math.min(index, total - 1)]
  const currentId = current?.id
  const currentTitle = current?.title

  const go = useCallback(
    (i: number) => {
      if (!total) return
      setIndex(Math.max(0, Math.min(total - 1, i)))
    },
    [total, setIndex],
  )
  const exit = useCallback(() => setIndex(null), [setIndex])

  // Sin zonas (las borraron mientras presentaba) → salir.
  useEffect(() => {
    if (!total) exit()
    else if (index > total - 1) go(total - 1)
  }, [total, index, exit, go])

  // Encuadre: solo al cambiar de diapositiva (no cuando alguien edita el título de una zona,
  // que volvería a encuadrar y pisaría el zoom que haya hecho quien presenta).
  useEffect(() => {
    if (!currentId || !rf.getInternalNode(currentId)) return
    // Margen en px: arriba queda la barra superior y abajo la barra de la presentación.
    void rf.fitView({
      nodes: [{ id: currentId }],
      duration: motionMs(700),
      maxZoom: 1.6,
      padding: { top: '88px', bottom: '96px', left: '32px', right: '32px' },
    })
  }, [currentId, index, rf])

  // Presencia: índice, total y título (el título sí puede cambiar en vivo).
  useEffect(() => {
    if (currentTitle === undefined) return
    presence.setLocal('presenting', { index, total, title: currentTitle })
  }, [currentTitle, index, total, presence])

  useEffect(() => () => presence.setLocal('presenting', null), [presence])

  // Teclado (en captura, para que no lo tomen los atajos del lienzo ni React Flow). Si hay un
  // menú o diálogo abierto (el "…" de la barra, el menú contextual, el historial), las teclas
  // son suyas; y Espacio/Enter sobre un botón activan ese botón.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (isTypingTarget(e.target) || inOverlay(e.target) || overlayOpen()) return
      if ((e.key === ' ' || e.key === 'Enter') && isControlTarget(e.target)) return
      let handled = true
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
        case 'PageDown':
        case ' ':
          go(index + 1)
          break
        case 'ArrowLeft':
        case 'ArrowUp':
        case 'PageUp':
          go(index - 1)
          break
        case 'Home':
          go(0)
          break
        case 'End':
          go(total - 1)
          break
        case 'Escape':
          exit()
          break
        default:
          handled = false
      }
      if (handled) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [go, exit, index, total])

  if (!current) return null

  return (
    <motion.div
      className="wz-present glass"
      role="toolbar"
      aria-label="Presentación"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
    >
      <IconButton icon={ChevronLeft} label="Anterior" shortcut="←" size="md" disabled={index <= 0} onClick={() => go(index - 1)} />
      <div className="flex min-w-0 flex-col items-center px-2">
        <motion.span
          key={current.id}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-[46vw] truncate text-[15px] font-semibold tracking-tight text-fg"
          aria-live="polite"
        >
          {current.title}
        </motion.span>
        <div className="mt-1.5 flex items-center gap-1.5" aria-hidden="true">
          {slides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              tabIndex={-1}
              onClick={() => go(i)}
              className={cn('wz-present-dot', i === index && 'is-active')}
              title={s.title}
            />
          ))}
        </div>
      </div>
      <IconButton icon={ChevronRight} label="Siguiente" shortcut="→" size="md" disabled={index >= total - 1} onClick={() => go(index + 1)} />
      <span className="wz-dock-sep" aria-hidden="true" />
      <span className="whitespace-nowrap px-1 font-mono text-xs tabular-nums text-muted">
        {index + 1} / {total}
      </span>
      <button type="button" onClick={exit} className="wz-present-exit" aria-label="Salir de la presentación">
        <X size={14} />
        Salir <Kbd className="ml-0.5">Esc</Kbd>
      </button>
    </motion.div>
  )
}
