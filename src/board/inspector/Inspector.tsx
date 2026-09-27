/**
 * Inspector: panel flotante a la derecha que muestra y edita lo seleccionado.
 *
 * - Se posiciona solo (absolute, a la derecha, debajo de la barra superior) y
 *   aparece/desaparece con animación cuando la selección deja de estar vacía / se vacía.
 * - Lee la selección del store de React Flow y edita SOLO vía `useBoard().actions`.
 * - Debe montarse dentro de <ReactFlowProvider> y <BoardProvider> (lo hace el lienzo).
 */
import './inspector.css'
import type { KeyboardEvent } from 'react'
import { useStore, type ReactFlowState } from '@xyflow/react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { EdgeInspector } from './EdgeInspector'
import { MultiInspector } from './MultiInspector'
import { NodeInspector } from './NodeInspector'
import { useSelectionIds, type SelectionIds } from './useSelection'
import { useBoard } from '../BoardContext'
import { WidgetErrorBoundary } from '@/components/ErrorBoundary'
import { NARROW_QUERY, useMediaQuery } from './utils'

type View =
  | { type: 'node'; id: string }
  | { type: 'edge'; id: string }
  | { type: 'multi'; nodeIds: string[]; edgeIds: string[] }

function viewOf({ nodeIds, edgeIds }: SelectionIds): View | null {
  const [firstNode] = nodeIds
  const [firstEdge] = edgeIds
  if (nodeIds.length === 1 && edgeIds.length === 0 && firstNode) return { type: 'node', id: firstNode }
  if (edgeIds.length === 1 && nodeIds.length === 0 && firstEdge) return { type: 'edge', id: firstEdge }
  if (nodeIds.length + edgeIds.length === 0) return null
  return { type: 'multi', nodeIds, edgeIds }
}

const NAV_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

/**
 * Teclado dentro del panel:
 * - Flechas/Inicio/Fin en un grupo de opciones (role="radio") → mueven el foco y eligen (como radios nativos).
 * - Las flechas no llegan al lienzo mientras el foco está en el panel (si no, moverían el nodo seleccionado).
 */
function onPanelKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
  if (!NAV_KEYS.has(e.key) || e.altKey || e.ctrlKey || e.metaKey) return
  const t = e.target as HTMLElement
  e.stopPropagation()
  if (t.getAttribute('role') !== 'radio') return
  const group = t.closest('[role="radiogroup"]')
  if (!group) return
  const radios = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]')).filter(
    (r) => !r.hasAttribute('disabled'),
  )
  const i = radios.indexOf(t)
  if (i < 0) return
  const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp'
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? radios.length - 1 : (i + (back ? -1 : 1) + radios.length) % radios.length
  e.preventDefault()
  radios[next]?.focus()
  radios[next]?.click()
}

/** true mientras se arrastra algún nodo (el panel se vuelve translúcido para no tapar). */
const selectDragging = (s: ReactFlowState): boolean => {
  for (const n of s.nodes) if (n.dragging) return true
  return false
}

/*
 * Ubicación del panel (el dock mide ~490px, está centrado abajo y tiene el mismo z-index):
 * - Escritorio: columna a la derecha. Por debajo de ~1220px el dock llegaría a meterse debajo
 *   del panel, así que el panel termina por encima del dock (bottom 84px) y lo deja libre.
 * - Teléfono (≤640px): hoja inferior a todo el ancho, apoyada sobre el dock, con alto acotado
 *   para que el lienzo (y el nodo que se edita) siga a la vista.
 */
const DESKTOP_CLASS =
  'pointer-events-none absolute bottom-3 right-3 top-[72px] z-30 flex w-[340px] max-w-[calc(100%-24px)] flex-col max-[1220px]:bottom-[84px]'
const SHEET_CLASS =
  'pointer-events-none absolute inset-x-2 bottom-[70px] z-30 flex h-[min(46dvh,420px)] flex-col justify-end'

export function Inspector() {
  const selection = useSelectionIds()
  const selected = viewOf(selection)
  const dragging = useStore(selectDragging)
  const narrow = useMediaQuery(NARROW_QUERY)
  const { editingNodeId } = useBoard()
  // En el teléfono, mientras se escribe inline en el nodo seleccionado (p. ej. uno recién creado)
  // la hoja no se abre: taparía el nodo junto con el teclado en pantalla. Aparece al terminar.
  const view = narrow && selected?.type === 'node' && editingNodeId === selected.id ? null : selected
  const off = narrow ? { y: 32 } : { x: 28 }

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {view ? (
          <motion.aside
            key="walden-inspector"
            aria-label="Propiedades de la selección"
            initial={{ opacity: 0, ...off, scale: 0.985 }}
            animate={{ opacity: dragging ? 0.35 : 1, x: 0, y: 0, scale: 1 }}
            exit={{ opacity: 0, ...off, scale: 0.985, transition: { duration: 0.16, ease: 'easeIn' } }}
            transition={{
              default: { type: 'spring', stiffness: 420, damping: 36, mass: 0.8 },
              opacity: { duration: 0.18 },
            }}
            className={narrow ? SHEET_CLASS : DESKTOP_CLASS}
          >
            <div
              onKeyDown={onPanelKeyDown}
              className={
                'glass wi-panel nowheel nopan nodrag flex max-h-full min-h-0 flex-col overflow-hidden rounded-2xl ' +
                (dragging ? 'pointer-events-none' : 'pointer-events-auto')
              }
            >
              {/* Si el panel falla (dato con forma inesperada), una selección nueva vuelve a intentar. */}
              <WidgetErrorBoundary
                label="el inspector"
                resetKey={[...selection.nodeIds, ...selection.edgeIds].join(',')}
                className="m-3"
              >
                <InspectorContent view={view} />
              </WidgetErrorBoundary>
            </div>
          </motion.aside>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  )
}

function InspectorContent({ view }: { view: View }) {
  switch (view.type) {
    case 'node':
      return <NodeInspector key={`n:${view.id}`} id={view.id} />
    case 'edge':
      return <EdgeInspector key={`e:${view.id}`} id={view.id} />
    case 'multi':
      return <MultiInspector key="multi" nodeIds={view.nodeIds} edgeIds={view.edgeIds} />
  }
}

export default Inspector
