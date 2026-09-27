import type { CSSProperties, ReactNode } from 'react'
import { AlertTriangle, ArrowRight, Ban, Check, ChevronDown, ClipboardList, Clock, Loader, Sun, type LucideIcon } from 'lucide-react'
import { daysBetween } from '@shared/plan'
import type { DevDoc } from '@shared/dev'
import { Reveal } from '../Sections'
import { fmtDay, relDays } from '../model'
import { activeFeatures, agendaFocus, capitalize, dayLabel, fmtDayLong, overdueTasks, sortedDays, tasksOn, type TaskGroup } from '../devModel'
import { FeatureChip, FeatureStatus, TaskMark, useModuleColors } from './devParts'

/** "Hoy" (o el próximo día hábil con tareas) + el último parte diario. */
export function DevToday({ doc, today, onOpenFeature }: { doc: DevDoc; today: string; onOpenFeature: (id: string) => void }) {
  const refYear = today.slice(0, 4)
  const colors = useModuleColors(doc)
  const focus = agendaFocus(doc, today)
  const day = focus.day
  const todayTasks = focus.kind === 'next' ? tasksOn(doc, today) : null
  const overdue = overdueTasks(doc, today)
  const overdueCount = overdue.reduce((s, g) => s + g.tasks.length, 0)
  const { enCurso, bloqueadas } = activeFeatures(doc)
  const last = sortedDays(doc)[0] ?? null

  const title = focus.kind === 'today' ? `Hoy · ${fmtDay(today, { refYear })}` : capitalize(fmtDayLong(day.date, refYear))
  const note =
    focus.kind === 'next'
      ? focus.reason === 'weekend'
        ? `Es fin de semana: lo que sigue es ${relDays(daysBetween(today, day.date))}`
        : `Hoy no hay tareas: lo que sigue es ${relDays(daysBetween(today, day.date))}`
      : focus.reason === 'weekend'
        ? 'Es fin de semana'
        : null

  return (
    <section id="hoy" aria-labelledby="today-title" className="pl-section grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_1fr]">
      <Reveal className="pl-card rounded-3xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id="today-title" className="inline-flex items-center gap-2 text-base font-semibold text-fg">
              <Sun size={17} className="text-warning" aria-hidden="true" />
              {title}
            </h2>
            {note ? <p className="mt-0.5 text-xs text-subtle">{note}</p> : null}
          </div>
          <span className="flex items-center gap-2 text-xs text-subtle">
            <span className="rounded-full bg-surface-2 px-2 py-0.5 font-medium">{dayLabel(doc, day.date)}</span>
            {day.total ? (
              <span className="tabular-nums">
                {day.done}/{day.total} {day.total === 1 ? 'tarea' : 'tareas'}
              </span>
            ) : null}
          </span>
        </div>

        {day.groups.length ? (
          <TaskGroups groups={day.groups} colors={colors} onOpenFeature={onOpenFeature} />
        ) : (
          <p className="rounded-2xl bg-surface-2/60 px-4 py-6 text-center text-sm text-muted">No hay tareas planificadas por ahora.</p>
        )}

        {todayTasks && todayTasks.total ? (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted">
            <Check size={13} className="text-success" strokeWidth={2.6} aria-hidden="true" />
            Hoy igual se {todayTasks.done === 1 ? 'tildó' : 'tildaron'} {todayTasks.done} de {todayTasks.total}{' '}
            {todayTasks.total === 1 ? 'tarea' : 'tareas'}.
          </p>
        ) : null}

        {overdueCount ? (
          <details className="dv-details mt-4 rounded-2xl border border-[color-mix(in_oklab,var(--warning)_30%,var(--line))] bg-[color-mix(in_oklab,var(--warning)_6%,transparent)] px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-warning-fg">
              <Clock size={15} aria-hidden="true" />
              {overdueCount === 1 ? 'Quedó 1 tarea atrasada' : `Quedaron ${overdueCount} tareas atrasadas`}
              <ChevronDown size={15} className="dv-chev ml-auto" aria-hidden="true" />
            </summary>
            <div className="mt-3">
              <TaskGroups groups={overdue} colors={colors} onOpenFeature={onOpenFeature} showDate refYear={refYear} />
            </div>
          </details>
        ) : null}

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-2">
          <ActiveList icon={Loader} label="En curso" tone="var(--brand)" empty="Nada en curso ahora.">
            {enCurso.map((f) => (
              <FeatureChip key={f.id} feature={f} color={colors.get(f.module) ?? 'var(--brand)'} onOpen={onOpenFeature} />
            ))}
          </ActiveList>
          <ActiveList icon={Ban} label="Trabadas" tone="var(--danger)" empty="Nada trabado.">
            {bloqueadas.map((f) => (
              <FeatureChip key={f.id} feature={f} color="var(--danger)" onOpen={onOpenFeature} />
            ))}
          </ActiveList>
        </div>
      </Reveal>

      <Reveal delay={0.05} className="pl-card rounded-3xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-base font-semibold text-fg">
            <ClipboardList size={17} className="text-brand" aria-hidden="true" />
            Último parte
          </h2>
          {last ? (
            <span className="text-xs text-subtle">
              {fmtDay(last.date, { refYear })} · {dayLabel(doc, last.date)} · {relDays(daysBetween(today, last.date))}
            </span>
          ) : null}
        </div>
        {last ? (
          <div className="space-y-4">
            <PartList icon={Check} tone="var(--success)" label="Hecho" items={last.done} />
            <PartList icon={ArrowRight} tone="var(--brand)" label="Sigue" items={last.next} />
            <PartList icon={AlertTriangle} tone="var(--warning)" label="Bloqueos" items={last.blockers} />
            <a href="#dia-a-dia" className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-fg">
              Ver todos los partes
              <ArrowRight size={12} aria-hidden="true" />
            </a>
          </div>
        ) : (
          <p className="text-sm text-muted">Todavía no hay partes cargados.</p>
        )}
      </Reveal>
    </section>
  )
}

export function TaskGroups({
  groups,
  colors,
  onOpenFeature,
  showDate,
  refYear,
}: {
  groups: TaskGroup[]
  colors: Map<string, string>
  onOpenFeature: (id: string) => void
  showDate?: boolean
  refYear?: string
}) {
  return (
    <ul className="space-y-3">
      {groups.map(({ feature, tasks }) => (
        <li key={feature.id} className="dv-group rounded-2xl" style={{ '--a': colors.get(feature.module) ?? 'var(--brand)' } as CSSProperties}>
          <button
            type="button"
            onClick={() => onOpenFeature(feature.id)}
            className="group flex w-full items-center gap-2 rounded-xl px-1 py-1 text-left"
            aria-label={`${feature.title}: ver detalle`}
          >
            <span className="dv-group-bar" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg group-hover:underline group-hover:decoration-[var(--line-strong)] group-hover:underline-offset-4">
              {feature.title}
            </span>
            <FeatureStatus feature={feature} className="shrink-0" />
          </button>
          <ul className="mt-1 space-y-1 pl-4">
            {tasks.map((t, i) => (
              <li key={`${i}-${t.title}`} className="flex items-start gap-2.5 text-sm">
                <TaskMark done={t.done} className="mt-0.5" />
                <span className={t.done ? 'text-muted line-through decoration-[var(--line-strong)]' : 'text-fg'}>{t.title}</span>
                {showDate && t.date ? <span className="ml-auto shrink-0 text-xs text-warning-fg">{fmtDay(t.date, { refYear })}</span> : null}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}

function ActiveList({ icon: Icon, label, tone, empty, children }: { icon: LucideIcon; label: string; tone: string; empty: string; children: ReactNode[] }) {
  return (
    <div className="min-w-0">
      <p className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">
        <Icon size={12} style={{ color: tone }} aria-hidden="true" />
        {label}
        <span className="tabular-nums">· {children.length}</span>
      </p>
      {children.length ? <div className="flex flex-wrap gap-1.5">{children}</div> : <p className="text-xs text-subtle">{empty}</p>}
    </div>
  )
}

function PartList({ icon: Icon, tone, label, items }: { icon: LucideIcon; tone: string; label: string; items: string[] }) {
  if (!items.length) return null
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">{label}</p>
      <ul className="space-y-1.5">
        {items.map((t, i) => (
          <li key={`${i}-${t}`} className="flex items-start gap-2 text-sm leading-relaxed text-fg">
            <Icon size={14} className="mt-[3px] shrink-0" style={{ color: tone }} strokeWidth={2.4} aria-hidden="true" />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
