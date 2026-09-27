import { useState, type CSSProperties } from 'react'
import { AlertTriangle, ArrowRight, Check, ChevronDown, ClipboardList, Gavel, Layers, Presentation, Target } from 'lucide-react'
import { devProgress, sprintName, type DevDoc } from '@shared/dev'
import { daysBetween } from '@shared/plan'
import { cn } from '@/lib/cn'
import { fmtDay, relDays } from '../model'
import { dayLabel, doneCount, sortedDays, sprintFeatures, sprintFocus } from '../devModel'
import { ProgressBar, SectionHeader } from '../parts'
import { Reveal } from '../Sections'
import { FeatureStatus, pctOf, useModuleColors } from './devParts'

// ───────────────────────────── Semanas ─────────────────────────────

export function SprintsSection({ doc, today, onOpenFeature }: { doc: DevDoc; today: string; onOpenFeature: (id: string) => void }) {
  const focus = sprintFocus(doc, today)
  const [open, setOpen] = useState<Set<string>>(() => new Set(focus.sprint ? [focus.sprint.id] : []))
  const colors = useModuleColors(doc)
  const refYear = today.slice(0, 4)
  const sprints = [...doc.sprints].sort((a, b) => a.start.localeCompare(b.start))
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <section id="semanas" aria-labelledby="sprints-title" className="pl-section">
      <SectionHeader
        id="sprints-title"
        eyebrow="Semanas"
        icon={Layers}
        title="Semana a semana"
        description="Cada semana tiene un objetivo y una demo el viernes. La actual está abierta."
        count={sprints.length}
      />
      <ol className="space-y-3">
        {sprints.map((s, idx) => {
          const features = sprintFeatures(doc, s.id)
          const count = doneCount(features)
          const pct = devProgress(features)
          const isOpen = open.has(s.id)
          const now = s.start <= today && today <= s.end
          const highlighted = focus.sprint?.id === s.id
          const complete = count.total > 0 && count.done === count.total
          const panelId = `sprint-panel-${s.id}`
          return (
            <li key={s.id}>
              <Reveal delay={Math.min(idx, 5) * 0.03}>
                <div className="pl-card dv-sprint-card rounded-2xl" data-now={highlighted ? 'true' : undefined}>
                  <button
                    type="button"
                    onClick={() => toggle(s.id)}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3.5 text-left sm:flex-nowrap sm:px-5"
                  >
                    <span className="dv-sprint-n" data-past={complete ? 'true' : undefined} data-now={highlighted && !complete ? 'true' : undefined}>
                      {complete ? <Check size={15} strokeWidth={3} aria-label={`${sprintName(s)} completa`} /> : s.n}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-[15px] font-semibold leading-snug text-fg">
                          {sprintName(s)} · {s.title}
                        </span>
                        {now ? <span className="rounded-full bg-brand px-2 py-0.5 text-[10.5px] font-bold text-white">Esta semana</span> : null}
                        {!now && highlighted ? <span className="rounded-full border border-brand px-2 py-0.5 text-[10.5px] font-bold text-brand">Arranca el lunes</span> : null}
                      </span>
                      <span className="mt-0.5 block text-xs text-subtle">
                        {fmtDay(s.start, { refYear })} → {fmtDay(s.end, { refYear })}
                      </span>
                    </span>
                    <span className="flex w-full items-center gap-3 sm:w-56">
                      <ProgressBar value={pct} label={`Avance de la ${sprintName(s).toLowerCase()}`} className="flex-1" />
                      <span className="w-[4.5rem] shrink-0 text-right text-xs tabular-nums text-muted">
                        {count.done}/{count.total} · {pct}%
                      </span>
                    </span>
                    <ChevronDown size={17} className={cn('hidden shrink-0 text-subtle transition-transform sm:block', isOpen && 'rotate-180')} aria-hidden="true" />
                  </button>
                  {isOpen ? (
                    <div id={panelId} className="border-t border-line px-4 pb-4 pt-3.5 sm:px-5">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="rounded-xl bg-surface-2/70 px-3.5 py-3">
                          <p className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">
                            <Target size={12} aria-hidden="true" />
                            Objetivo
                          </p>
                          <p className="text-sm leading-relaxed text-fg">{s.goal}</p>
                        </div>
                        {s.demo ? (
                          <div className="dv-demo rounded-xl px-3.5 py-3">
                            <p className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-brand">
                              <Presentation size={12} aria-hidden="true" />
                              Demo del viernes
                            </p>
                            <p className="text-sm leading-relaxed text-fg">{s.demo}</p>
                          </div>
                        ) : null}
                      </div>
                      {features.length ? (
                        <ul className="mt-3 divide-y divide-[var(--line)]">
                          {features.map((f) => (
                            <li key={f.id}>
                              <button
                                type="button"
                                onClick={() => onOpenFeature(f.id)}
                                className="group flex w-full items-center gap-3 py-2.5 text-left"
                                style={{ '--a': colors.get(f.module) ?? 'var(--brand)' } as CSSProperties}
                              >
                                <span aria-hidden="true" className="h-8 w-1 shrink-0 rounded-full bg-[var(--a)]" />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-medium text-fg group-hover:underline group-hover:decoration-[var(--line-strong)] group-hover:underline-offset-4">
                                    {f.title}
                                  </span>
                                  <span className="block text-xs text-subtle">
                                    {f.start === f.end ? fmtDay(f.start, { refYear }) : `${fmtDay(f.start, { refYear })} → ${fmtDay(f.end, { refYear })}`}
                                    {f.tasks.length ? ` · ${f.tasks.filter((t) => t.done).length}/${f.tasks.length} tareas` : ''}
                                  </span>
                                </span>
                                <span className="hidden w-20 sm:block">
                                  <ProgressBar value={pctOf(f)} color="var(--a)" label={`Avance de ${f.title}`} className="h-1.5" />
                                </span>
                                <FeatureStatus feature={f} className="shrink-0" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-3 text-sm text-subtle">Sin features cargadas todavía.</p>
                      )}
                    </div>
                  ) : null}
                </div>
              </Reveal>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

// ───────────────────────────── Día a día (partes) ─────────────────────────────

export function DayLogSection({ doc, today }: { doc: DevDoc; today: string }) {
  const [all, setAll] = useState(false)
  const days = sortedDays(doc)
  if (!days.length) return null
  const refYear = today.slice(0, 4)
  const LIMIT = 5
  const shown = all ? days : days.slice(0, LIMIT)
  return (
    <section id="dia-a-dia" aria-labelledby="days-title" className="pl-section">
      <SectionHeader id="days-title" eyebrow="Día a día" icon={ClipboardList} title="Partes diarios" description="Qué hicimos, qué sigue y qué nos traba. Lo último, arriba." count={days.length} />
      <ol className="relative space-y-4">
        <span aria-hidden="true" className="pl-log-line absolute bottom-2 left-[17px] top-2 hidden w-px sm:block" />
        {shown.map((d, idx) => (
          <li key={d.date} className="relative sm:pl-12">
            <Reveal delay={Math.min(idx, 5) * 0.04}>
              <span
                className="pl-log-icon absolute left-0 top-3 z-[1] hidden h-9 w-9 place-items-center rounded-full text-[11px] font-bold tabular-nums sm:grid"
                style={{ '--k': d.blockers.length ? 'var(--warning)' : 'var(--brand)' } as CSSProperties}
                aria-hidden="true"
              >
                {Number(d.date.slice(8))}
              </span>
              <article className="pl-card rounded-2xl p-4 sm:p-5">
                <header className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h3 className="text-[15px] font-semibold text-fg">
                    {fmtDay(d.date, { refYear })} · {dayLabel(doc, d.date)}
                  </h3>
                  <span className="text-xs text-subtle">{relDays(daysBetween(today, d.date))}</span>
                </header>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <LogCol icon={Check} tone="var(--success)" label="Hecho" items={d.done} />
                  <LogCol icon={ArrowRight} tone="var(--brand)" label="Sigue" items={d.next} empty="—" />
                  <LogCol icon={AlertTriangle} tone="var(--warning)" label="Bloqueos" items={d.blockers} empty="Ninguno" />
                </div>
              </article>
            </Reveal>
          </li>
        ))}
      </ol>
      {days.length > LIMIT ? (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-fg"
        >
          <ChevronDown size={15} className={cn('transition-transform', all && 'rotate-180')} aria-hidden="true" />
          {all ? 'Ver menos' : `Ver todos (${days.length})`}
        </button>
      ) : null}
    </section>
  )
}

function LogCol({ icon: Icon, tone, label, items, empty }: { icon: typeof Check; tone: string; label: string; items: string[]; empty?: string }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">{label}</p>
      {items.length ? (
        <ul className="space-y-1.5">
          {items.map((t, i) => (
            <li key={`${i}-${t}`} className="flex items-start gap-2 text-sm leading-relaxed text-fg">
              <Icon size={14} className="mt-[3px] shrink-0" style={{ color: tone }} strokeWidth={2.4} aria-hidden="true" />
              <span className="min-w-0">{t}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-subtle">{empty}</p>
      )}
    </div>
  )
}

// ───────────────────────────── Decisiones técnicas ─────────────────────────────

export function DevDecisionsSection({ doc, today }: { doc: DevDoc; today: string }) {
  if (!doc.decisions.length) return null
  const refYear = today.slice(0, 4)
  const decisions = doc.decisions
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (a.d.state === b.d.state ? 0 : a.d.state === 'propuesta' ? -1 : 1) || b.d.date.localeCompare(a.d.date) || b.i - a.i)
  const pending = decisions.filter((x) => x.d.state === 'propuesta').length
  return (
    <section id="decisiones" aria-labelledby="dev-decisions-title" className="pl-section">
      <SectionHeader
        id="dev-decisions-title"
        eyebrow="Decisiones técnicas"
        icon={Gavel}
        title="Cómo lo construimos"
        description={pending ? `${pending === 1 ? 'Hay 1 propuesta' : `Hay ${pending} propuestas`} por decidir; arriba de todo.` : 'Todas las decisiones están tomadas.'}
        count={decisions.length}
      />
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {decisions.map(({ d, i }, idx) => (
          <li key={`${i}-${d.date}`}>
            <Reveal delay={Math.min(idx, 5) * 0.03} className="h-full">
              <div className="pl-card h-full rounded-2xl p-4" data-state={d.state}>
                <div className="flex flex-wrap items-center gap-2">
                  {d.state === 'tomada' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--success)_15%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-success">
                      <Check size={11} strokeWidth={3} aria-hidden="true" />
                      Tomada
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[color-mix(in_oklab,var(--brand)_55%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-brand">
                      Propuesta · por decidir
                    </span>
                  )}
                  <span className="text-xs text-subtle">{fmtDay(d.date, { refYear })}</span>
                </div>
                <h3 className="mt-2 text-[15px] font-semibold leading-snug text-fg">{d.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{d.detail}</p>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  )
}
