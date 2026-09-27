import { useMemo, useState, type ReactNode } from 'react'
import { CalendarDays, Rocket } from 'lucide-react'
import type { DevDoc } from '@shared/dev'
import { Segmented } from '@/ui'
import { devRange, type DevZoom } from '../devModel'
import { SectionHeader, useMediaQuery } from '../parts'
import { DevAgenda } from './DevAgenda'
import { DevGantt } from './DevGantt'

const ZOOM_KEY = 'walden:dev-timeline'

function readZoom(): DevZoom {
  try {
    const v = localStorage.getItem(ZOOM_KEY)
    return v === 'launch' || v === 'all' ? v : 'focus'
  } catch {
    return 'focus'
  }
}

/** Timeline día a día: Gantt por día en pantallas medianas/grandes, agenda por día en el celular. */
export function DevTimelineSection({ doc, today, onOpenFeature }: { doc: DevDoc; today: string; onOpenFeature: (id: string) => void }) {
  const [zoom, setZoomState] = useState<DevZoom>(readZoom)
  const narrow = useMediaQuery('(max-width: 639px)')
  const setZoom = (z: DevZoom) => {
    setZoomState(z)
    try {
      localStorage.setItem(ZOOM_KEY, z)
    } catch {
      /* ignore */
    }
  }
  const range = useMemo(() => devRange(doc, zoom, today), [doc, zoom, today])

  return (
    <section id="timeline" aria-labelledby="dev-timeline-title" className="pl-section">
      <SectionHeader
        id="dev-timeline-title"
        eyebrow="Timeline"
        icon={CalendarDays}
        title="Día a día, feature por feature"
        description={
          narrow
            ? 'Lo que toca cada día de las próximas dos semanas. Tocá una feature para ver el detalle.'
            : 'Cada fila es un módulo y cada barra, una feature. Los puntitos son sus tareas (llenos = hechas). Hacé clic en una barra para ver el detalle.'
        }
        aside={
          narrow ? undefined : (
            <Segmented<DevZoom>
              ariaLabel="Rango del timeline"
              value={zoom}
              onChange={setZoom}
              size="md"
              options={[
                { value: 'focus', label: '2 semanas' },
                { value: 'launch', label: 'Hasta el arranque' },
                { value: 'all', label: 'Todo' },
              ]}
            />
          )
        }
      />
      {narrow ? (
        <DevAgenda doc={doc} today={today} onOpenFeature={onOpenFeature} />
      ) : (
        <div className="pl-card overflow-hidden rounded-3xl">
          <DevGantt doc={doc} range={range} zoom={zoom} today={today} onOpenFeature={onOpenFeature} />
          <Legend />
        </div>
      )}
    </section>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-5 py-3.5 text-xs text-muted">
      <LegendItem swatch={<span className="pl-swatch" data-status="hecho" />} label="Lista" />
      <LegendItem swatch={<span className="pl-swatch" data-status="en_curso" />} label="En curso" />
      <LegendItem swatch={<span className="pl-swatch" data-status="pendiente" />} label="Pendiente" />
      <LegendItem swatch={<span className="pl-swatch" data-status="bloqueado" />} label="Trabada" />
      <span className="hidden h-4 w-px bg-line sm:block" aria-hidden="true" />
      <LegendItem
        swatch={
          <span className="inline-flex items-center gap-1">
            <span className="dv-dot dv-dot-legend" data-done="true" />
            <span className="dv-dot dv-dot-legend" />
          </span>
        }
        label="Tarea hecha / pendiente"
      />
      <LegendItem swatch={<span className="dv-swatch-weekend" />} label="Fin de semana" />
      <LegendItem swatch={<span className="dv-swatch-today" />} label="Hoy" />
      <LegendItem
        swatch={
          <span className="grid h-4 w-4 place-items-center rounded-full bg-gradient-brand text-white">
            <Rocket size={9} />
          </span>
        }
        label="Arranque"
      />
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
