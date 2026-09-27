/**
 * Pestaña "Desarrollo · día a día" de /plan: lo que construimos nosotros (Ezequiel + Claude),
 * día a día, semana a semana y feature a feature. Sale de GET /api/plan/desarrollo.
 */
import { useMemo } from 'react'
import type { DevDoc, DevFeature } from '@shared/dev'
import type { PlanDoc } from '@shared/plan'
import { JumpNav } from '../JumpNav'
import { DevHero } from './DevHero'
import { DevDecisionsSection, DayLogSection, SprintsSection } from './DevSections'
import { DevTimelineSection } from './DevTimeline'
import { DevToday } from './DevToday'
import { FeatureSheet } from './FeatureSheet'
import './dev.css'

const JUMPS = [
  { href: '#hoy', label: 'Hoy' },
  { href: '#timeline', label: 'Timeline' },
  { href: '#semanas', label: 'Semanas' },
  { href: '#dia-a-dia', label: 'Día a día' },
  { href: '#decisiones', label: 'Decisiones técnicas' },
]

export function DevView({
  doc,
  plan,
  today,
  now,
  openId,
  onOpenFeature,
  onCloseFeature,
  onOpenImplItem,
}: {
  doc: DevDoc
  plan: PlanDoc | null
  today: string
  now: number
  openId: string | null
  onOpenFeature: (id: string) => void
  onCloseFeature: () => void
  onOpenImplItem: (id: string) => void
}) {
  const features = useMemo(() => new Map<string, DevFeature>(doc.features.map((f) => [f.id, f])), [doc])
  const opened = openId ? (features.get(openId) ?? null) : null

  return (
    <>
      <DevHero doc={doc} today={today} now={now} />
      <JumpNav label="Secciones del desarrollo" jumps={JUMPS} />
      <div className="mt-10 space-y-16 sm:mt-12 sm:space-y-20">
        <DevToday doc={doc} today={today} onOpenFeature={onOpenFeature} />
        <DevTimelineSection doc={doc} today={today} onOpenFeature={onOpenFeature} />
        <SprintsSection doc={doc} today={today} onOpenFeature={onOpenFeature} />
        <DayLogSection doc={doc} today={today} />
        <DevDecisionsSection doc={doc} today={today} />
      </div>
      <FeatureSheet
        doc={doc}
        plan={plan}
        feature={opened}
        today={today}
        onClose={onCloseFeature}
        onOpenFeature={onOpenFeature}
        onOpenImplItem={onOpenImplItem}
      />
    </>
  )
}
