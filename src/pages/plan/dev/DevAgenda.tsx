import { useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, Flag, Play, Rocket } from 'lucide-react'
import type { DevDoc } from '@shared/dev'
import { fmtDay } from '../model'
import { agendaDays, capitalize, dayLabel } from '../devModel'
import { FeatureChip, useModuleColors } from './devParts'
import { TaskGroups } from './DevToday'

const STEP = 14

/** Versión celular del timeline: agenda por día (los próximos ~14 días). */
export function DevAgenda({ doc, today, onOpenFeature }: { doc: DevDoc; today: string; onOpenFeature: (id: string) => void }) {
  const [count, setCount] = useState(STEP)
  const colors = useModuleColors(doc)
  const refYear = today.slice(0, 4)
  const days = useMemo(() => agendaDays(doc, today, count), [doc, today, count])

  return (
    <div className="space-y-3">
      {days.map((d) => {
        const isToday = d.date === today
        const isTarget = d.date === doc.target.date
        const color = (id: string) => colors.get(id) ?? 'var(--brand)'
        const empty = !d.groups.length && !d.starts.length && !d.ends.length && !d.running.length
        return (
          <section key={d.date} className="pl-card pl-agenda-week rounded-2xl p-4" data-now={isToday ? 'true' : undefined} aria-label={fmtDay(d.date, { refYear })}>
            <header className="mb-3 flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-semibold text-fg">{capitalize(fmtDay(d.date, { refYear }))}</h3>
              <span className="text-xs text-subtle">{dayLabel(doc, d.date)}</span>
              {isToday ? <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-white">Hoy</span> : null}
            </header>
            {isTarget ? (
              <p className="mb-3 flex items-center gap-2 rounded-xl bg-gradient-brand px-3 py-2 text-sm font-semibold text-white">
                <Rocket size={15} aria-hidden="true" />
                {doc.target.label}
              </p>
            ) : null}
            {d.groups.length ? <TaskGroups groups={d.groups} colors={colors} onOpenFeature={onOpenFeature} /> : null}
            {d.starts.length ? (
              <ChipRow icon={<Play size={11} aria-hidden="true" />} label="Arranca">
                {d.starts.map((f) => (
                  <FeatureChip key={f.id} feature={f} color={color(f.module)} onOpen={onOpenFeature} />
                ))}
              </ChipRow>
            ) : null}
            {d.ends.length ? (
              <ChipRow icon={<Flag size={11} aria-hidden="true" />} label="Tiene que quedar lista">
                {d.ends.map((f) => (
                  <FeatureChip key={f.id} feature={f} color={color(f.module)} onOpen={onOpenFeature} />
                ))}
              </ChipRow>
            ) : null}
            {d.running.length ? (
              <ChipRow label="Sigue en marcha">
                {d.running.map((f) => (
                  <FeatureChip key={f.id} feature={f} color={color(f.module)} onOpen={onOpenFeature} />
                ))}
              </ChipRow>
            ) : null}
            {empty ? <p className="text-sm text-subtle">Sin tareas planificadas.</p> : null}
          </section>
        )
      })}
      <button
        type="button"
        onClick={() => setCount((c) => c + STEP)}
        className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line-strong px-4 py-3 text-sm font-medium text-muted hover:text-fg"
      >
        <ChevronDown size={15} aria-hidden="true" />
        Ver dos semanas más
      </button>
    </div>
  )
}

function ChipRow({ icon, label, children }: { icon?: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="mt-3">
      <p className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">
        {icon}
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  )
}
