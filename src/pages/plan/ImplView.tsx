/**
 * Pestaña "Implementación" de /plan: lo que Brian y Valentin abren cada semana para ver el avance
 * de la puesta en marcha (contador al arranque, pedidos, timeline, fases, por qué, decisiones,
 * riesgos y bitácora). Sale de GET /api/plan.
 */
import { useMemo } from 'react'
import type { DevDoc } from '@shared/dev'
import type { PlanDoc, PlanItem } from '@shared/plan'
import type { PublicUser } from '@shared/types'
import { PlanHero } from './Hero'
import { ItemSheet } from './ItemSheet'
import { JumpNav } from './JumpNav'
import { AsksSection, DecisionsRisksSection, LogSection, PainsSection, PhasesSection } from './Sections'
import { TimelineSection } from './Timeline'

const JUMPS = [
  { href: '#pedidos', label: 'Pedidos' },
  { href: '#timeline', label: 'Timeline' },
  { href: '#fases', label: 'Fases' },
  { href: '#por-que', label: 'Por qué' },
  { href: '#decisiones', label: 'Decisiones y riesgos' },
  { href: '#bitacora', label: 'Bitácora' },
]

export function ImplView({
  plan,
  dev,
  today,
  now,
  users,
  openId,
  onOpenItem,
  onCloseItem,
  onOpenFeature,
}: {
  plan: PlanDoc
  dev: DevDoc | null
  today: string
  now: number
  users: PublicUser[]
  openId: string | null
  onOpenItem: (id: string) => void
  onCloseItem: () => void
  onOpenFeature: (id: string) => void
}) {
  const items = useMemo(() => new Map<string, PlanItem>(plan.items.map((i) => [i.id, i])), [plan])
  const openedItem = openId ? (items.get(openId) ?? null) : null

  return (
    <>
      <PlanHero plan={plan} today={today} now={now} onOpenItem={onOpenItem} />
      <JumpNav label="Secciones del plan" jumps={JUMPS} />
      <div className="mt-12 space-y-16 sm:mt-14 sm:space-y-20">
        <AsksSection plan={plan} items={items} today={today} users={users} onOpenItem={onOpenItem} />
        <TimelineSection plan={plan} today={today} onOpenItem={onOpenItem} />
        <PhasesSection plan={plan} today={today} onOpenItem={onOpenItem} />
        <PainsSection plan={plan} items={items} onOpenItem={onOpenItem} />
        <DecisionsRisksSection plan={plan} today={today} />
        <LogSection plan={plan} today={today} />
      </div>
      <ItemSheet plan={plan} dev={dev} item={openedItem} today={today} users={users} onClose={onCloseItem} onOpenFeature={onOpenFeature} />
    </>
  )
}
