import { useMemo, useState, type CSSProperties } from 'react'
import { ChevronDown, Flag, Rocket, Snowflake, Star } from 'lucide-react'
import type { PlanDoc, PlanItem, PlanMilestone } from '@shared/plan'
import { ACCENT_HEX } from '@/lib/accents'
import { layoutWeeks, type GanttRange } from './ganttLayout'
import { addDays, fmtDay, freezeRanges, overlaps, rangeLabel } from './model'
import { StatusChip } from './parts'

type Week = {
  monday: string
  sunday: string
  starts: PlanItem[]
  continuing: PlanItem[]
  milestones: PlanMilestone[]
  frozen: boolean
}

/** Versión celular del timeline: agenda por semana (lunes a domingo). */
export function Agenda({ plan, range, today, onOpenItem }: { plan: PlanDoc; range: GanttRange; today: string; onOpenItem: (id: string) => void }) {
  const [showPast, setShowPast] = useState(false)
  const refYear = today.slice(0, 4)
  const laneColor = useMemo(() => new Map(plan.lanes.map((l) => [l.id, ACCENT_HEX[l.accent]])), [plan.lanes])

  const weeks = useMemo<Week[]>(() => {
    const freezes = freezeRanges(plan)
    return layoutWeeks(range, 1)
      .map(({ date: monday }) => {
        const sunday = addDays(monday, 6)
        const touching = plan.items.filter((i) => overlaps(i.start, i.end, monday, sunday))
        return {
          monday,
          sunday,
          starts: touching.filter((i) => i.start >= monday).sort((a, b) => a.start.localeCompare(b.start)),
          continuing: touching.filter((i) => i.start < monday),
          milestones: plan.milestones
            .filter((m) => m.date >= monday && m.date <= sunday && m.kind !== 'congelamiento')
            .sort((a, b) => a.date.localeCompare(b.date)),
          frozen: freezes.some((f) => overlaps(f.start, f.end ?? '9999-12-31', monday, sunday)),
        }
      })
      .filter((w) => w.starts.length || w.continuing.length || w.milestones.length)
  }, [plan, range])

  // Primera semana que no terminó (la actual o, si no tiene nada, la próxima con algo): lo anterior se pliega.
  const curIdx = weeks.findIndex((w) => w.sunday >= today)
  const firstShown = curIdx > 0 && !showPast ? curIdx : 0
  const hiddenPast = firstShown

  return (
    <div className="space-y-3">
      {hiddenPast > 0 ? (
        <button
          type="button"
          onClick={() => setShowPast(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line-strong px-4 py-3 text-sm font-medium text-muted hover:text-fg"
        >
          <ChevronDown size={15} aria-hidden="true" />
          Ver {hiddenPast === 1 ? 'la semana anterior' : `las ${hiddenPast} semanas anteriores`}
        </button>
      ) : null}
      {weeks.slice(firstShown).map((w) => {
        const now = w.monday <= today && today <= w.sunday
        return (
          <section key={w.monday} className="pl-card pl-agenda-week rounded-2xl p-4" data-now={now ? 'true' : undefined} aria-label={`Semana del ${fmtDay(w.monday)}`}>
            <header className="mb-3 flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-semibold text-fg">Semana del {fmtDay(w.monday, { refYear })}</h3>
              {now ? <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-white">Esta semana</span> : null}
              {w.frozen ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--info)_14%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-[color-mix(in_oklab,var(--info)_70%,var(--fg))]">
                  <Snowflake size={11} aria-hidden="true" />
                  Congelamiento
                </span>
              ) : null}
            </header>

            {w.milestones.length ? (
              <ul className="mb-3 space-y-1.5">
                {w.milestones.map((m) => (
                  <li
                    key={m.id}
                    className={
                      m.kind === 'arranque'
                        ? 'flex items-center gap-2.5 rounded-xl bg-gradient-brand px-3 py-2 text-sm font-semibold text-white'
                        : 'flex items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2 text-sm text-fg'
                    }
                  >
                    {m.kind === 'arranque' ? (
                      <Rocket size={15} aria-hidden="true" />
                    ) : m.kind === 'evento' ? (
                      <Flag size={14} className="text-subtle" aria-hidden="true" />
                    ) : (
                      <span className="pl-diamond" data-done={m.status === 'hecho' ? 'true' : undefined} aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1">
                      {m.title}
                      {m.status === 'hecho' ? <span className="ml-1 text-success">✓</span> : null}
                    </span>
                    <span className={m.kind === 'arranque' ? 'text-xs text-white/85' : 'text-xs text-subtle'}>{fmtDay(m.date, { refYear })}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {w.starts.length ? (
              <ul className="space-y-2">
                {w.starts.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => onOpenItem(i.id)}
                      className="pl-agenda-row flex w-full flex-col gap-1.5 rounded-xl bg-surface-2/70 px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
                      data-status={i.status}
                      style={{ '--a': laneColor.get(i.lane) ?? 'var(--brand)' } as CSSProperties}
                    >
                      <span className="flex items-start gap-1.5 text-sm font-medium leading-snug text-fg">
                        {i.priority === 'imprescindible' ? (
                          <Star size={11} className="mt-1 shrink-0 text-warning" fill="currentColor" strokeWidth={0} aria-label="Imprescindible" />
                        ) : null}
                        {i.title}
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        <StatusChip status={i.status} progress={i.progress} size="xs" />
                        <span className="text-xs text-subtle">{rangeLabel(i.start, i.end, refYear)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {w.continuing.length ? (
              <div className="mt-3">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">Sigue en marcha</p>
                <ul className="flex flex-wrap gap-1.5">
                  {w.continuing.map((i) => (
                    <li key={i.id} className="max-w-full">
                      <button
                        type="button"
                        onClick={() => onOpenItem(i.id)}
                        className="pl-item-chip"
                        data-status={i.status}
                        style={{ '--a': laneColor.get(i.lane) ?? 'var(--brand)' } as CSSProperties}
                      >
                        <span className="pl-item-chip-dot" aria-hidden="true" />
                        <span className="truncate">{i.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        )
      })}
    </div>
  )
}
