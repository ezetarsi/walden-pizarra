import { motion } from 'motion/react'
import { CalendarCheck, Check, Hammer, Rocket, Sparkles, TrendingUp } from 'lucide-react'
import { devDayNumber, devProgress, sprintName, type DevDoc } from '@shared/dev'
import { timeAgo } from '@/lib/format'
import { countdownText, countdownTo, fmtDay } from '../model'
import { capitalize, devFullRange, doneCount, fmtDayLong, launchFeatures, sprintFeatures, sprintFocus } from '../devModel'
import { fadeUp, heroContainer } from '../Hero'
import { ProgressBar, ProgressRing } from '../parts'
import { BurnUp } from './BurnUp'

const fmtN = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 })

export function DevHero({ doc, today, now }: { doc: DevDoc; today: string; now: number }) {
  const refYear = today.slice(0, 4)
  const dayN = devDayNumber(doc, today)
  const cd = countdownTo(doc.target.date, today)
  const launch = launchFeatures(doc)
  const launchPct = devProgress(launch)
  const allPct = devProgress(doc.features)
  const all = doneCount(doc.features)
  const launchCount = doneCount(launch)
  const focus = sprintFocus(doc, today)
  const sprint = focus.sprint
  const sFeatures = sprint ? sprintFeatures(doc, sprint.id) : []
  const sCount = doneCount(sFeatures)
  const sPct = devProgress(sFeatures)
  const closing = focus.closing ? doneCount(sprintFeatures(doc, focus.closing.id)) : null
  const updated = Date.parse(doc.updatedAt)
  const workDone = doc.features.reduce((s, f) => s + (f.status === 'hecho' ? f.estimateDays : 0), 0)
  const workTotal = doc.features.reduce((s, f) => s + f.estimateDays, 0)

  const sprintLabel =
    focus.kind === 'current' ? 'Esta semana' : focus.kind === 'next' ? 'Arranca el lunes' : focus.kind === 'upcoming' ? 'Primera semana' : 'Última semana'

  return (
    <motion.section initial="hidden" animate="show" variants={heroContainer} aria-labelledby="dev-title" id="resumen" className="pl-section">
      <motion.div variants={fadeUp} className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted backdrop-blur">
          <Sparkles size={13} className="text-brand" aria-hidden="true" />
          Proyecto Walden · Desarrollo
        </span>
        {Number.isFinite(updated) ? (
          <span className="inline-flex items-center gap-2 rounded-full px-2 py-1 text-xs text-subtle" title={new Date(updated).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}>
            <span className="wp-live-dot" aria-hidden="true" />
            Actualizado {timeAgo(Math.min(updated, now), now)}
          </span>
        ) : null}
      </motion.div>

      <motion.h1 id="dev-title" variants={fadeUp} className="mt-5 text-4xl font-semibold tracking-tight text-fg sm:text-5xl lg:text-[56px] lg:leading-[1.05]">
        <span className="text-gradient-brand">{doc.title}</span>
      </motion.h1>
      <motion.p variants={fadeUp} className="mt-4 max-w-3xl text-base leading-relaxed text-muted sm:text-lg">
        {doc.subtitle}
      </motion.p>

      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_1fr]">
        {/* Día N + semana actual */}
        <motion.div variants={fadeUp} className="pl-card relative overflow-hidden rounded-3xl p-6 sm:p-8">
          <div aria-hidden="true" className="bg-aurora pointer-events-none absolute inset-0 opacity-80" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
          <div className="relative">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">
              <Hammer size={13} aria-hidden="true" />
              {dayN >= 1 ? `Construyendo desde el ${fmtDay(doc.start, { refYear })}` : `Arrancamos el ${fmtDay(doc.start, { refYear })}`}
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-3">
              {dayN >= 1 ? (
                <span className="flex items-end gap-2">
                  <span className="sr-only">Día {dayN} de desarrollo</span>
                  <span className="dv-day-word" aria-hidden="true">
                    Día
                  </span>
                  <span className="pl-countdown-num text-gradient-brand" aria-hidden="true">
                    {dayN}
                  </span>
                </span>
              ) : (
                <span className="flex items-end gap-2">
                  <span className="sr-only">{1 - dayN === 1 ? 'Falta 1 día para arrancar' : `Faltan ${1 - dayN} días para arrancar`}</span>
                  <span className="pl-countdown-num text-gradient-brand" aria-hidden="true">
                    {1 - dayN}
                  </span>
                  <span className="dv-day-word" aria-hidden="true">
                    {1 - dayN === 1 ? 'día para arrancar' : 'días para arrancar'}
                  </span>
                </span>
              )}
              <div className="pb-2">
                <p className="text-lg font-semibold leading-snug text-fg sm:text-xl">{capitalize(fmtDayLong(today, refYear))}</p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-medium text-muted">
                  <Rocket size={15} className="text-brand" aria-hidden="true" />
                  {countdownText(cd)}
                </p>
              </div>
            </div>

            {sprint ? (
              <div className="mt-6 rounded-2xl border border-line bg-surface/70 p-4 backdrop-blur">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">{sprintLabel}</span>
                  <span className="text-xs text-subtle">{fmtDay(sprint.start, { refYear })} → {fmtDay(sprint.end, { refYear })}</span>
                </div>
                <p className="mt-1.5 text-[17px] font-semibold leading-snug tracking-tight text-fg">
                  {sprintName(sprint)} · {sprint.title}
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <ProgressBar value={sPct} label={`Avance de la ${sprintName(sprint).toLowerCase()}`} className="flex-1" />
                  <span className="shrink-0 text-xs font-medium tabular-nums text-muted">
                    {sCount.done}/{sCount.total} listas · {sPct}%
                  </span>
                </div>
                {focus.closing && closing ? (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted">
                    <Check size={13} className={closing.done === closing.total ? 'text-success' : 'text-subtle'} strokeWidth={2.6} aria-hidden="true" />
                    {sprintName(focus.closing)} cerró con {closing.done} de {closing.total} features listas.
                  </p>
                ) : null}
              </div>
            ) : null}

            <dl className="mt-5 grid grid-cols-3 gap-3 text-center sm:text-left">
              <Stat label="Features listas" value={`${all.done}/${all.total}`} />
              <Stat label="Para el arranque" value={`${launchCount.done}/${launchCount.total}`} />
              <Stat label="Días de trabajo" value={`${fmtN(workDone)}/${fmtN(workTotal)}`} />
            </dl>
          </div>
        </motion.div>

        {/* Avance + burn-up */}
        <motion.div variants={fadeUp} className="pl-card flex flex-col gap-5 rounded-3xl p-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
              <ProgressRing value={launchPct} label="Construido para el arranque" size={104} stroke={11}>
                <span className="text-2xl font-semibold tabular-nums tracking-tight text-fg">{launchPct}%</span>
              </ProgressRing>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">Hasta el arranque</p>
                <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted">
                  <CalendarCheck size={12} aria-hidden="true" />
                  {fmtDay(doc.target.date, { weekday: false })}
                </p>
              </div>
            </div>
            <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
              <ProgressRing value={allPct} label="Todo el desarrollo" size={80} stroke={9} color="var(--fg-subtle)">
                <span className="text-lg font-semibold tabular-nums text-fg">{allPct}%</span>
              </ProgressRing>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">Todo</p>
                <p className="mt-0.5 text-xs text-muted">Hasta el {fmtDay(devFullRange(doc).end, { weekday: false, refYear })}</p>
              </div>
            </div>
          </div>
          <div className="border-t border-line pt-4">
            <p className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">
              <TrendingUp size={13} aria-hidden="true" />
              Planificado vs. terminado
            </p>
            <BurnUp doc={doc} today={today} />
          </div>
        </motion.div>
      </div>
    </motion.section>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2/70 px-3 py-2.5">
      <dt className="text-[11px] font-medium leading-tight text-subtle">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums tracking-tight text-fg">{value}</dd>
    </div>
  )
}
