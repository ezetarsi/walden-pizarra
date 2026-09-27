import { motion, type Variants } from 'motion/react'
import { CalendarCheck, Flag, Rocket, Sparkles, Sun } from 'lucide-react'
import { daysBetween, progressOf, type PlanDoc } from '@shared/plan'
import { ACCENT_HEX } from '@/lib/accents'
import { timeAgo } from '@/lib/format'
import { countdownText, countdownTo, fmtDay, focusWeek, launchItems, nextMilestone, relDays, thisWeekItems } from './model'
import { ProgressRing, StatusChip } from './parts'

const EASE: [number, number, number, number] = [0.2, 0.8, 0.2, 1]
export const heroContainer: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } } }
export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
}

export function PlanHero({ plan, today, now, onOpenItem }: { plan: PlanDoc; today: string; now: number; onOpenItem: (id: string) => void }) {
  const refYear = today.slice(0, 4)
  const cd = countdownTo(plan.goal.date, today)
  const launchPct = progressOf(launchItems(plan))
  const allPct = progressOf(plan.items)
  const week = thisWeekItems(plan, today)
  const weekRange = focusWeek(today)
  const next = nextMilestone(plan)
  const updated = Date.parse(plan.updatedAt)
  const laneColor = new Map(plan.lanes.map((l) => [l.id, ACCENT_HEX[l.accent]]))

  return (
    <motion.section initial="hidden" animate="show" variants={heroContainer} aria-labelledby="plan-title" id="resumen" className="pl-section">
      <motion.div variants={fadeUp} className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted backdrop-blur">
          <Sparkles size={13} className="text-brand" aria-hidden="true" />
          Proyecto Walden · Implementación
        </span>
        {Number.isFinite(updated) ? (
          <span className="inline-flex items-center gap-2 rounded-full px-2 py-1 text-xs text-subtle" title={new Date(updated).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}>
            <span className="wp-live-dot" aria-hidden="true" />
            Actualizado {timeAgo(updated, now)}
          </span>
        ) : null}
      </motion.div>

      <motion.h1 id="plan-title" variants={fadeUp} className="mt-5 text-4xl font-semibold tracking-tight text-fg sm:text-5xl lg:text-[56px] lg:leading-[1.05]">
        <span className="text-gradient-brand">{plan.title}</span>
      </motion.h1>
      <motion.p variants={fadeUp} className="mt-4 max-w-3xl text-base leading-relaxed text-muted sm:text-lg">
        {plan.subtitle}
      </motion.p>

      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* Contador */}
        <motion.div variants={fadeUp} className="pl-card relative overflow-hidden rounded-3xl p-6 sm:p-8">
          <div aria-hidden="true" className="bg-aurora pointer-events-none absolute inset-0 opacity-80" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
          <div className="relative">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">
              <Rocket size={13} aria-hidden="true" />
              {plan.goal.label}
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-2">
              {cd.kind === 'today' ? (
                <span className="pl-countdown-num text-gradient-brand">¡Hoy!</span>
              ) : (
                <span className="pl-countdown-num text-gradient-brand">{cd.days}</span>
              )}
              <div className="pb-2">
                <p className="text-lg font-semibold leading-snug text-fg sm:text-xl">{countdownText(cd)}</p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-medium text-muted">
                  <CalendarCheck size={15} className="text-brand" aria-hidden="true" />
                  {fmtDay(plan.goal.date, { refYear })}
                </p>
              </div>
            </div>
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted">{plan.goal.detail}</p>
          </div>
        </motion.div>

        {/* Avance */}
        <motion.div variants={fadeUp} className="pl-card flex flex-col justify-center gap-6 rounded-3xl p-6 sm:flex-row sm:items-center sm:justify-around lg:flex-col lg:items-stretch lg:px-8">
          <div className="flex items-center gap-5">
            <ProgressRing value={launchPct} label="Avance hacia el arranque" size={136} stroke={13}>
              <span>
                <span className="block text-3xl font-semibold tabular-nums tracking-tight text-fg">{launchPct}%</span>
              </span>
            </ProgressRing>
            <div className="min-w-0 max-w-[15rem]">
              <p className="text-sm font-semibold text-fg">Avance hacia el arranque</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">Todo lo que tiene que estar listo para el {fmtDay(plan.goal.date, { weekday: false })}.</p>
            </div>
          </div>
          <div className="flex items-center gap-4 lg:border-t lg:border-line lg:pt-5">
            <ProgressRing value={allPct} label="Proyecto completo" size={84} stroke={9} color="var(--fg-subtle)">
              <span className="text-lg font-semibold tabular-nums text-fg">{allPct}%</span>
            </ProgressRing>
            <div className="min-w-0 max-w-[15rem]">
              <p className="text-sm font-semibold text-fg">Proyecto completo</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">Hasta el WMS en el depósito.</p>
            </div>
          </div>
        </motion.div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* Esta semana */}
        <motion.div variants={fadeUp} className="pl-card rounded-3xl p-5 sm:p-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-base font-semibold text-fg">
              <Sun size={17} className="text-warning" aria-hidden="true" />
              {weekRange.label}
            </h2>
            <span className="text-xs text-subtle">
              {fmtDay(weekRange.start, { weekday: false })} al {fmtDay(weekRange.end, { weekday: false })}
            </span>
          </div>
          {week.length ? (
            <ul className="divide-y divide-[var(--line)]">
              {week.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => onOpenItem(i.id)}
                    className="group flex w-full items-center gap-3 rounded-lg py-2.5 text-left"
                  >
                    <span aria-hidden="true" className="h-8 w-1 shrink-0 rounded-full" style={{ background: laneColor.get(i.lane) ?? 'var(--brand)' }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-fg group-hover:underline group-hover:decoration-[var(--line-strong)] group-hover:underline-offset-4">
                        {i.title}
                      </span>
                      <span className="block text-xs text-subtle">
                        {i.status === 'hecho'
                          ? 'Terminado'
                          : i.status === 'bloqueado'
                            ? 'Trabado: necesitamos destrabarlo'
                            : daysBetween(today, i.end) < 0
                            ? `Tenía que terminar ${relDays(daysBetween(today, i.end))}`
                            : i.start > today && i.status !== 'en_curso'
                              ? `Empieza ${relDays(daysBetween(today, i.start))}`
                              : `Hasta el ${fmtDay(i.end, { refYear })}`}
                      </span>
                    </span>
                    <StatusChip status={i.status} progress={i.progress} size="xs" className="shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nada programado para esta semana.</p>
          )}
        </motion.div>

        {/* Próximo hito */}
        <motion.div variants={fadeUp} className="pl-card relative overflow-hidden rounded-3xl p-5 sm:p-6">
          <h2 className="mb-3 inline-flex items-center gap-2 text-base font-semibold text-fg">
            <Flag size={17} className="text-brand" aria-hidden="true" />
            Próximo hito
          </h2>
          {next ? (
            <div>
              <p className="text-xl font-semibold leading-snug tracking-tight text-fg">{next.title}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                <span>{fmtDay(next.date, { refYear })}</span>
                <span aria-hidden="true">·</span>
                <span className={daysBetween(today, next.date) < 0 ? 'font-semibold text-warning-fg' : 'font-medium text-brand'}>
                  {relDays(daysBetween(today, next.date))}
                </span>
              </p>
              {next.detail ? <p className="mt-3 text-sm leading-relaxed text-muted">{next.detail}</p> : null}
            </div>
          ) : (
            <p className="text-sm text-muted">Cumplimos todos los hitos. 🎉</p>
          )}
        </motion.div>
      </div>
    </motion.section>
  )
}
