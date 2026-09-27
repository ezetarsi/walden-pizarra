/**
 * Pizarra vacía: tarjeta central con sugerencias, botones rápidos y plantillas.
 */
import { motion } from 'motion/react'
import { toast } from 'sonner'
import { LayoutTemplate, MousePointerClick } from 'lucide-react'
import { TEMPLATES } from '@shared/templates'
import { LOCAL_ORIGIN, replaceContent } from '@shared/yboard'
import { KIND_DEFAULT_ACCENT, NOTE_VARIANT_ACCENT } from '@shared/defaults'
import { ACCENT_HEX, KIND_META, VARIANT_META } from './catalog'
import { useBoardInternals } from './internals'
import { useCommands } from './useCommands'
import type { CreateSpec } from './canvasUi'
import { useFlowSelector } from './useFlowBinding'
import type { LucideIcon } from 'lucide-react'
import { useReactFlow } from '@xyflow/react'

const QUICK: Array<{ spec: CreateSpec; label: string; icon: LucideIcon; color: string }> = [
  { spec: { kind: 'system' }, label: 'Un sistema', icon: KIND_META.system.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.system] },
  { spec: { kind: 'note', variant: 'idea' }, label: 'Una idea', icon: VARIANT_META.idea.icon, color: ACCENT_HEX[NOTE_VARIANT_ACCENT.idea] },
  { spec: { kind: 'zone' }, label: 'Una zona', icon: KIND_META.zone.icon, color: ACCENT_HEX[KIND_DEFAULT_ACCENT.zone] },
]

export function EmptyBoard({ synced }: { synced: boolean }) {
  const { binding, yboard } = useBoardInternals()
  const empty = useFlowSelector(binding, (s) => s.nodes.length === 0)
  const cmd = useCommands()
  const rf = useReactFlow()
  if (!synced || !empty) return null

  const templates = TEMPLATES.filter((t) => t.id !== 'blank')

  const applyTemplate = (id: (typeof templates)[number]['id']) => {
    const t = TEMPLATES.find((x) => x.id === id)
    if (!t) return
    replaceContent(yboard.doc, t.build(), LOCAL_ORIGIN)
    yboard.undoManager.stopCapturing()
    toast.success(`Plantilla “${t.name}” lista`, { description: 'Podés deshacer con Ctrl+Z.' })
    setTimeout(() => void rf.fitView({ padding: 0.15, duration: 600, maxZoom: 1 }), 120)
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
        className="wz-empty glass pointer-events-auto"
      >
        <div className="wz-empty-orb" aria-hidden="true">
          <MousePointerClick size={22} />
        </div>
        <h2 className="mt-4 text-xl font-semibold tracking-tight text-fg">Tu pizarra está vacía</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Hacé <strong className="text-fg">doble clic</strong> en cualquier lugar para anotar una idea, o empezá con algo de esto:
        </p>
        <div className="mt-5 grid grid-cols-3 gap-2">
          {QUICK.map((q) => {
            const Icon = q.icon
            return (
              <button key={q.label} type="button" className="wz-empty-btn" onClick={() => cmd.createNode(q.spec)} style={{ ['--k' as string]: q.color }}>
                <span className="wz-empty-btn-icon">
                  <Icon size={18} />
                </span>
                <span>{q.label}</span>
              </button>
            )
          })}
        </div>
        {templates.length ? (
          <>
            <div className="mt-6 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-subtle">
              <LayoutTemplate size={13} />
              Usar una plantilla
              <span className="h-px flex-1 bg-line" />
            </div>
            <div className="mt-3 flex flex-col gap-1.5">
              {templates.map((t) => (
                <button key={t.id} type="button" className="wz-template-btn" onClick={() => applyTemplate(t.id)}>
                  <span className="text-xl" aria-hidden="true">
                    {t.emoji}
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block text-sm font-medium text-fg">{t.name}</span>
                    <span className="block truncate text-xs text-muted">{t.description}</span>
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : null}
      </motion.div>
    </div>
  )
}
