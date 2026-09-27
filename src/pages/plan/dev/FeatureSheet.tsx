import type { CSSProperties, ReactNode } from 'react'
import * as D from '@radix-ui/react-dialog'
import { ArrowRight, CalendarDays, ChevronDown, Code2, Gauge, GitBranch, Hand, Hourglass, Layers, ListChecks, Rocket, X, type LucideIcon } from 'lucide-react'
import { sprintName, type DevDoc, type DevFeature } from '@shared/dev'
import type { PlanDoc } from '@shared/plan'
import { ACCENT_HEX } from '@/lib/accents'
import { fmtDay, rangeLabel } from '../model'
import { dependencies, dependents, estimateLabel, featureWhen, isLate } from '../devModel'
import { LaneDot, ProgressBar } from '../parts'
import { FeatureStatus, pctOf, TaskMark } from './devParts'

/** Detalle de una feature de desarrollo: hoja lateral (escritorio) o inferior (celular). */
export function FeatureSheet({
  doc,
  plan,
  feature,
  today,
  onClose,
  onOpenFeature,
  onOpenImplItem,
}: {
  doc: DevDoc
  plan: PlanDoc | null
  feature: DevFeature | null
  today: string
  onClose: () => void
  onOpenFeature: (id: string) => void
  onOpenImplItem: (id: string) => void
}) {
  return (
    <D.Root open={feature !== null} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[900] animate-fade-in bg-black/40 backdrop-blur-[2px]" />
        <D.Content className="pl-sheet focus:outline-none" aria-describedby={undefined}>
          {feature ? (
            <SheetBody key={feature.id} doc={doc} plan={plan} f={feature} today={today} onOpenFeature={onOpenFeature} onOpenImplItem={onOpenImplItem} />
          ) : null}
          <D.Close
            className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-xl text-subtle transition-colors hover:bg-surface-2 hover:text-fg"
            aria-label="Cerrar"
          >
            <X size={18} />
          </D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

function SheetBody({
  doc,
  plan,
  f,
  today,
  onOpenFeature,
  onOpenImplItem,
}: {
  doc: DevDoc
  plan: PlanDoc | null
  f: DevFeature
  today: string
  onOpenFeature: (id: string) => void
  onOpenImplItem: (id: string) => void
}) {
  const refYear = today.slice(0, 4)
  const mod = doc.modules.find((m) => m.id === f.module)
  const color = mod ? ACCENT_HEX[mod.accent] : 'var(--brand)'
  const sprint = doc.sprints.find((s) => s.id === f.sprint)
  const deps = dependencies(doc, f)
  const waiting = deps.filter((d) => d.status !== 'hecho')
  const next = dependents(doc, f)
  const tasksDone = f.tasks.filter((t) => t.done).length
  const late = isLate(f, today)
  const planItems = new Map((plan?.items ?? []).map((i) => [i.id, i]))
  const featureColor = (x: DevFeature) => {
    const m = doc.modules.find((mm) => mm.id === x.module)
    return m ? ACCENT_HEX[m.accent] : 'var(--brand)'
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-6 pb-8 sm:p-7">
      <div className="mb-2 flex flex-wrap items-center gap-2 pr-10 text-xs font-medium text-muted">
        {mod ? (
          <span className="inline-flex items-center gap-1.5">
            <LaneDot color={color} className="h-2 w-2" />
            {mod.label}
          </span>
        ) : null}
        {sprint ? (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {sprintName(sprint)} · {sprint.title}
            </span>
          </>
        ) : null}
      </div>
      <D.Title className="pr-10 text-xl font-semibold leading-snug tracking-tight text-fg">{f.title}</D.Title>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <FeatureStatus feature={f} size="sm" />
        {late ? (
          <span className="inline-flex h-6 items-center rounded-full bg-[color-mix(in_oklab,var(--warning)_14%,transparent)] px-2 text-xs font-semibold text-warning-fg">
            Atrasada
          </span>
        ) : null}
        <span className="inline-flex h-6 items-center gap-1 rounded-full bg-surface-2 px-2 text-xs font-medium text-muted">
          <Gauge size={12} aria-hidden="true" />
          {estimateLabel(f.estimateDays)}
        </span>
      </div>

      {f.status !== 'hecho' ? (
        <div className="mt-4 flex items-center gap-3">
          <ProgressBar value={pctOf(f)} color={color} label={`Avance de ${f.title}`} className="flex-1" />
          <span className="shrink-0 text-xs tabular-nums text-muted">{pctOf(f)}%</span>
        </div>
      ) : null}

      <dl className="mt-5 grid grid-cols-1 gap-3 rounded-2xl border border-line bg-surface-2/60 p-4 text-sm">
        <Info icon={CalendarDays} label="Cuándo">
          <span className="text-fg">{rangeLabel(f.start, f.end, refYear)}</span>
          <span className={late ? 'block text-xs font-medium text-warning-fg' : 'block text-xs text-subtle'}>{featureWhen(f, today)}</span>
        </Info>
        {mod ? (
          <Info icon={Layers} label="Módulo">
            <span className="inline-flex items-center gap-2 text-fg">
              <LaneDot color={color} className="h-2 w-2" />
              {mod.label}
            </span>
          </Info>
        ) : null}
        {sprint ? (
          <Info icon={Hourglass} label="Semana">
            <span className="text-fg">
              {sprintName(sprint)} · {sprint.title}
            </span>
            <span className="block text-xs text-subtle">
              {fmtDay(sprint.start, { refYear })} → {fmtDay(sprint.end, { refYear })}
            </span>
          </Info>
        ) : null}
      </dl>

      <p className="mt-5 text-[15px] leading-relaxed text-fg">{f.summary}</p>

      {f.tech ? (
        <details className="dv-details dv-tech mt-4 rounded-2xl border border-line bg-surface-2/50 px-4 py-3">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-muted hover:text-fg">
            <Code2 size={15} aria-hidden="true" />
            Detalle técnico
            <ChevronDown size={15} className="dv-chev ml-auto" aria-hidden="true" />
          </summary>
          <p className="mt-2 whitespace-pre-line font-mono text-[12.5px] leading-relaxed text-muted">{f.tech}</p>
        </details>
      ) : null}

      {f.tasks.length ? (
        <Block icon={ListChecks} title="Tareas" aside={`${tasksDone}/${f.tasks.length}`}>
          <ul className="space-y-1">
            {f.tasks.map((t, i) => {
              const overdue = !t.done && t.date && t.date < today
              return (
                <li key={`${i}-${t.title}`} className="flex items-start gap-2.5 rounded-xl px-2 py-1.5 text-sm hover:bg-surface-2/60">
                  <TaskMark done={t.done} className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className={t.done ? 'text-muted line-through decoration-[var(--line-strong)]' : 'text-fg'}>{t.title}</span>
                    {t.done && t.doneOn && t.doneOn !== t.date ? <span className="block text-xs text-subtle">Hecha el {fmtDay(t.doneOn, { refYear })}</span> : null}
                  </span>
                  {t.date ? (
                    <span className={overdue ? 'shrink-0 text-xs font-medium text-warning-fg' : 'shrink-0 text-xs text-subtle'}>{fmtDay(t.date, { refYear })}</span>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </Block>
      ) : null}

      {deps.length ? (
        <Block icon={GitBranch} title="Depende de">
          {waiting.length ? (
            <p className="mb-2 rounded-xl bg-[color-mix(in_oklab,var(--warning)_9%,transparent)] px-3 py-2 text-xs font-medium text-warning-fg">
              Esperando a {listText(waiting.map((d) => d.title))}.
            </p>
          ) : (
            <p className="mb-2 text-xs text-subtle">Todo lo que necesita ya está listo.</p>
          )}
          <FeatureList features={deps} color={featureColor} onOpen={onOpenFeature} />
        </Block>
      ) : null}

      {next.length ? (
        <Block icon={ArrowRight} title="Después destraba">
          <FeatureList features={next} color={featureColor} onOpen={onOpenFeature} />
        </Block>
      ) : null}

      {f.needs.length ? (
        <Block icon={Hand} title="Necesitamos">
          <ul className="space-y-1.5">
            {f.needs.map((n, i) => (
              <li
                key={`${i}-${n}`}
                className="rounded-xl border border-[color-mix(in_oklab,var(--warning)_30%,var(--line))] bg-[color-mix(in_oklab,var(--warning)_7%,transparent)] px-3 py-2 text-sm text-fg"
              >
                {n}
              </li>
            ))}
          </ul>
        </Block>
      ) : null}

      {f.impl.length ? (
        <Block icon={Rocket} title="Para la implementación">
          <p className="mb-2 text-xs text-subtle">Tareas del plan de implementación que esta feature hace posibles.</p>
          <div className="flex flex-wrap gap-1.5">
            {f.impl.map((id) => {
              const item = planItems.get(id)
              const lane = item && plan ? plan.lanes.find((l) => l.id === item.lane) : undefined
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onOpenImplItem(id)}
                  className="pl-item-chip"
                  data-status={item?.status}
                  style={{ '--a': lane ? ACCENT_HEX[lane.accent] : 'var(--brand)' } as CSSProperties}
                  aria-label={`${item?.title ?? id}: ver en el plan de implementación`}
                >
                  <span className="pl-item-chip-dot" aria-hidden="true" />
                  <span className="truncate">{item?.title ?? id}</span>
                  <ArrowRight size={12} className="shrink-0 text-subtle" aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </Block>
      ) : null}
    </div>
  )
}

function listText(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

function FeatureList({ features, color, onOpen }: { features: DevFeature[]; color: (f: DevFeature) => string; onOpen: (id: string) => void }) {
  return (
    <ul className="space-y-1.5">
      {features.map((d) => (
        <li key={d.id}>
          <button
            type="button"
            onClick={() => onOpen(d.id)}
            className="group flex w-full items-center gap-2.5 rounded-xl bg-surface-2/70 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-2"
          >
            <LaneDot color={color(d)} className="h-2 w-2" />
            <span className="min-w-0 flex-1 truncate font-medium text-fg group-hover:underline group-hover:underline-offset-4">{d.title}</span>
            <FeatureStatus feature={d} className="shrink-0" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function Block({ icon: Icon, title, aside, children }: { icon: LucideIcon; title: string; aside?: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-fg">
        <Icon size={15} className="text-brand" aria-hidden="true" />
        {title}
        {aside ? <span className="ml-auto text-xs font-medium tabular-nums text-subtle">{aside}</span> : null}
      </h3>
      {children}
    </section>
  )
}

function Info({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-3 text-subtle">
        <Icon size={14} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">{label}</dt>
        <dd className="mt-0.5">{children}</dd>
      </div>
    </div>
  )
}
