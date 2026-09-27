import { useMemo, useState, type ReactNode } from 'react'
import { CalendarRange, Flag, Rocket, Star } from 'lucide-react'
import type { PlanDoc } from '@shared/plan'
import { Segmented } from '@/ui'
import { Agenda } from './Agenda'
import { Gantt } from './Gantt'
import { weekRange } from './ganttLayout'
import { fullRange } from './model'
import { SectionHeader, useMediaQuery } from './parts'

type Mode = 'focus' | 'all'

const MODE_KEY = 'walden:plan-timeline'

function readMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === 'all' ? 'all' : 'focus'
  } catch {
    return 'focus'
  }
}

/** Sección del timeline: Gantt en pantallas medianas/grandes, agenda por semana en el celular. */
export function TimelineSection({ plan, today, onOpenItem }: { plan: PlanDoc; today: string; onOpenItem: (id: string) => void }) {
  const [mode, setModeState] = useState<Mode>(readMode)
  const narrow = useMediaQuery('(max-width: 639px)')
  const setMode = (m: Mode) => {
    setModeState(m)
    try {
      localStorage.setItem(MODE_KEY, m)
    } catch {
      /* ignore */
    }
  }

  const range = useMemo(() => {
    const r = mode === 'focus' ? plan.focus : fullRange(plan)
    return weekRange(r.start, r.end)
  }, [mode, plan])

  return (
    <section id="timeline" aria-labelledby="timeline-title" className="pl-section">
      <SectionHeader
        id="timeline-title"
        eyebrow="Timeline"
        icon={CalendarRange}
        title="Semana a semana"
        description={
          narrow
            ? 'Qué arranca cada semana. Tocá una tarea para ver el detalle.'
            : 'Cada fila es un frente de trabajo. Pasá el mouse o hacé clic en una barra para ver el detalle.'
        }
        aside={
          <Segmented<Mode>
            ariaLabel="Rango del timeline"
            value={mode}
            onChange={setMode}
            size="md"
            options={[
              { value: 'focus', label: 'Hasta el arranque' },
              { value: 'all', label: 'Todo el proyecto' },
            ]}
          />
        }
      />
      {narrow ? (
        <Agenda plan={plan} range={range} today={today} onOpenItem={onOpenItem} />
      ) : (
        <div className="pl-card overflow-hidden rounded-3xl">
          <Gantt plan={plan} range={range} fit={mode === 'focus'} today={today} onOpenItem={onOpenItem} />
          <Legend />
        </div>
      )}
    </section>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-5 py-3.5 text-xs text-muted">
      <LegendItem swatch={<span className="pl-swatch" data-status="hecho" />} label="Listo" />
      <LegendItem swatch={<span className="pl-swatch" data-status="en_curso" />} label="En curso" />
      <LegendItem swatch={<span className="pl-swatch" data-status="pendiente" />} label="Pendiente" />
      <LegendItem swatch={<span className="pl-swatch" data-status="bloqueado" />} label="Trabado" />
      <span className="hidden h-4 w-px bg-line sm:block" aria-hidden="true" />
      <LegendItem swatch={<Star size={11} className="text-fg" fill="currentColor" strokeWidth={0} />} label="Imprescindible para el arranque" />
      <LegendItem swatch={<span className="pl-diamond" />} label="Hito" />
      <LegendItem
        swatch={
          <span className="grid h-4 w-4 place-items-center rounded-full bg-gradient-brand text-white">
            <Rocket size={9} />
          </span>
        }
        label="Arranque"
      />
      <LegendItem swatch={<Flag size={12} className="text-subtle" />} label="Fecha de la temporada" />
      <LegendItem swatch={<span className="pl-swatch pl-swatch-freeze" />} label="Congelamiento" />
      <LegendItem swatch={<span className="inline-block h-3.5 w-0.5 rounded bg-brand" />} label="Hoy" />
    </div>
  )
}

function LegendItem({ swatch, label }: { swatch: ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="inline-flex items-center">
        {swatch}
      </span>
      {label}
    </span>
  )
}
