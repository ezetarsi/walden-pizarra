import { useMemo, type CSSProperties } from 'react'
import { Check } from 'lucide-react'
import { featureDone, type DevDoc, type DevFeature } from '@shared/dev'
import { ACCENT_HEX } from '@/lib/accents'
import { cn } from '@/lib/cn'
import { STATUS_LABEL } from '../model'
import { StatusChip } from '../parts'

export function useModuleColors(doc: DevDoc): Map<string, string> {
  return useMemo(() => new Map(doc.modules.map((m) => [m.id, ACCENT_HEX[m.accent]])), [doc.modules])
}

export const pctOf = (f: DevFeature): number => Math.round(featureDone(f) * 100)

/** Chip de estado de una feature (con el % de sus tareas si está en curso). */
export function FeatureStatus({ feature, size = 'xs', className }: { feature: DevFeature; size?: 'xs' | 'sm'; className?: string }) {
  return <StatusChip status={feature.status} progress={pctOf(feature)} size={size} className={className} />
}

/** Chip clickeable de una feature (abre su detalle). */
export function FeatureChip({ feature, color, onOpen, className }: { feature: DevFeature; color: string; onOpen: (id: string) => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(feature.id)}
      className={cn('pl-item-chip', className)}
      data-status={feature.status}
      style={{ '--a': color } as CSSProperties}
      title={`${feature.title} · ${STATUS_LABEL[feature.status]}`}
    >
      {feature.status === 'hecho' ? (
        <Check size={12} className="shrink-0 text-success" strokeWidth={2.6} aria-hidden="true" />
      ) : (
        <span className="pl-item-chip-dot" aria-hidden="true" />
      )}
      <span className="truncate">{feature.title}</span>
      {feature.status === 'en_curso' ? <span className="shrink-0 tabular-nums text-subtle">{pctOf(feature)}%</span> : null}
    </button>
  )
}

/** ✓ / ○ de una tarea. */
export function TaskMark({ done, className }: { done: boolean; className?: string }) {
  return done ? (
    <span className={cn('dv-task-mark', className)} data-done="true" role="img" aria-label="Hecha">
      <Check size={10} strokeWidth={3.2} aria-hidden="true" />
    </span>
  ) : (
    <span className={cn('dv-task-mark', className)} role="img" aria-label="Pendiente" />
  )
}
