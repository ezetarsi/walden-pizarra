import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AlertTriangle, Ban, Check, Rocket } from 'lucide-react'
import { sprintName, sprintShort, type DevDoc } from '@shared/dev'
import { readableOn } from '@/lib/color'
import { Tooltip } from '@/ui'
import { useMeasureText } from '../Gantt'
import { layoutMonths, rangeDays, xOf, type GanttRange } from '../ganttLayout'
import { fmtDay, fmtMonth, rangeLabel, STATUS_LABEL } from '../model'
import { dayColumns, DOT, estimateLabel, isLate, layoutDevLanes, layoutSprints, type DevBar, type DevZoom } from '../devModel'
import { LaneDot } from '../parts'
import { pctOf, useModuleColors } from './devParts'

const LANE_W = 176
const SUB_H = 42
const BAR_H = 34
const MONTHS_H = 26
const DAYS_H = 40
const SPRINTS_H = 32

type Props = {
  doc: DevDoc
  range: GanttRange
  zoom: DevZoom
  today: string
  onOpenFeature: (id: string) => void
}

/** Timeline día a día: columnas por día, semanas (sprints) arriba y una fila por módulo. */
export function DevGantt({ doc, range, zoom, today, onOpenFeature }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [cw, setCw] = useState(0)
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    setCw(el.clientWidth)
    const ro = new ResizeObserver(() => setCw(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const days = rangeDays(range)
  const avail = cw ? (cw - LANE_W) / days : 0
  const minW = zoom === 'focus' ? 30 : zoom === 'launch' ? 22 : 16
  const dayW = Math.floor(Math.max(minW, zoom === 'focus' ? Math.min(64, avail) : avail) * 100) / 100
  const W = days * dayW
  const measure = useMeasureText()
  const colors = useModuleColors(doc)
  const refYear = today.slice(0, 4)

  const lanes = useMemo(() => layoutDevLanes(doc, range, dayW, measure), [doc, range, dayW, measure])
  const cols = useMemo(() => dayColumns(range, dayW), [range, dayW])
  const months = useMemo(() => layoutMonths(range, dayW, fmtMonth), [range, dayW])
  const sprints = useMemo(() => layoutSprints(doc, range, dayW), [doc, range, dayW])

  const todayIn = today >= range.start && today <= range.end
  const todayX = xOf(range, today, dayW)
  const target = doc.target.date
  const targetIn = target >= range.start && target <= range.end
  const targetX = xOf(range, target, dayW)
  const showInitial = dayW >= 22

  // Que "Hoy" quede a la vista (a un cuarto del ancho visible).
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const visible = el.clientWidth - LANE_W
    const goal = todayIn ? todayX + dayW / 2 - visible * 0.25 : 0
    el.scrollLeft = Math.max(0, Math.min(goal, el.scrollWidth - el.clientWidth))
  }, [todayIn, todayX, dayW, W])

  return (
    <div ref={scrollRef} className="pl-scroll dv-gantt relative overflow-x-auto overscroll-x-contain" tabIndex={-1}>
      <div className="relative" style={{ width: LANE_W + W, minWidth: '100%' }}>
        {/* Fondo: fines de semana, grilla por día y semana, hoy y arranque */}
        <div aria-hidden="true" className="pointer-events-none absolute bottom-0" style={{ left: LANE_W, width: W, top: MONTHS_H }}>
          <div className="dv-daylines absolute inset-0" style={{ '--d': `${dayW}px` } as CSSProperties} />
          {cols.map((c) =>
            c.initial === 'S' ? (
              <div key={c.date} className="dv-weekend absolute bottom-0 top-0" style={{ left: c.left, width: dayW * 2 }} />
            ) : c.initial === 'L' && c.left > 0 ? (
              <div key={c.date} className="dv-weekline absolute bottom-0 top-0" style={{ left: c.left }} />
            ) : null,
          )}
          {months.slice(1).map((m) => (
            <div key={m.key} className="pl-monthline absolute bottom-0 top-0" style={{ left: m.left }} />
          ))}
          {todayIn ? <div className="dv-todaycol absolute bottom-0 top-0" style={{ left: todayX, width: dayW }} /> : null}
          {targetIn ? <div className="dv-targetline absolute bottom-0" style={{ left: targetX, top: DAYS_H }} /> : null}
        </div>

        {/* Meses (+ arranque) */}
        <Row h={MONTHS_H} label={<span className="sr-only">Meses</span>} className="pl-row-head">
          {months.map((m, i) => (
            <div key={m.key} className="absolute top-0 h-full" style={{ left: m.left, width: m.width }}>
              <span className="dv-month-label truncate text-[12px] font-semibold capitalize text-fg" style={{ left: LANE_W, maxWidth: m.width }}>
                {m.width > 110 ? m.label : m.short}
                {i === 0 || m.key.endsWith('-01') ? <span className="ml-1 font-normal text-subtle">{m.year}</span> : null}
              </span>
            </div>
          ))}
          {targetIn ? (
            <span className="dv-target-pill" style={{ left: targetX }} title={`${doc.target.label}: ${fmtDay(target, { refYear })}`}>
              <Rocket size={11} aria-hidden="true" />
              Arranque
            </span>
          ) : null}
        </Row>

        {/* Días */}
        <Row h={DAYS_H} label={<span className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-subtle">Días</span>} className={dayW < 22 ? 'pl-row-head dv-compact' : 'pl-row-head'}>
          {cols.map((c) => {
            const isToday = c.date === today
            const show = showInitial || dayW >= 16 || c.initial === 'L'
            return (
              <div
                key={c.date}
                className="dv-daycell absolute top-0 flex h-full flex-col items-center justify-center"
                data-weekend={c.weekend ? 'true' : undefined}
                data-today={isToday ? 'true' : undefined}
                data-target={c.date === target ? 'true' : undefined}
                style={{ left: c.left, width: dayW }}
                title={fmtDay(c.date, { refYear })}
              >
                {showInitial ? <span className="dv-daycell-wd">{c.initial}</span> : null}
                {show ? <span className="dv-daycell-num">{c.day}</span> : null}
              </div>
            )
          })}
        </Row>

        {/* Semanas (sprints) */}
        <Row h={SPRINTS_H} label={<RowTitle>Semanas</RowTitle>}>
          {sprints.map(({ sprint, left, width, clippedStart, clippedEnd }) => {
            const now = sprint.start <= today && today <= sprint.end
            const label = `${sprintShort(sprint)} · ${sprint.title}`
            return (
              <Tooltip
                key={sprint.id}
                content={
                  <span className="flex max-w-80 flex-col gap-0.5 whitespace-normal py-0.5">
                    <span className="font-semibold">
                      {sprintName(sprint)} · {sprint.title}
                    </span>
                    <span className="font-normal text-white/75">{rangeLabel(sprint.start, sprint.end, refYear)}</span>
                    <span className="font-normal text-white/75">{sprint.goal}</span>
                  </span>
                }
              >
                <div
                  tabIndex={0}
                  role="img"
                  aria-label={`${sprintName(sprint)}, ${sprint.title}: ${rangeLabel(sprint.start, sprint.end, refYear)}${now ? ', en curso' : ''}`}
                  className="dv-sprint absolute top-1.5 flex h-[22px] items-center overflow-hidden px-2"
                  data-now={now ? 'true' : undefined}
                  data-past={sprint.end < today ? 'true' : undefined}
                  data-clip-start={clippedStart ? 'true' : undefined}
                  data-clip-end={clippedEnd ? 'true' : undefined}
                  style={{ left: left + 1, width: width - 2 }}
                >
                  <span className="truncate text-[11.5px] font-semibold">{width > 60 ? label : sprintShort(sprint)}</span>
                </div>
              </Tooltip>
            )
          })}
        </Row>

        {/* Módulos */}
        {lanes.length ? (
          lanes.map(({ module, bars, rows, done, total }) => {
            const c = colors.get(module.id) ?? '#8b5cf6'
            return (
              <Row
                key={module.id}
                h={rows * SUB_H + 8}
                label={
                  <span className="flex min-w-0 items-center gap-2">
                    <LaneDot color={c} />
                    <span className="min-w-0 truncate text-[13px] font-medium text-fg">{module.label}</span>
                    <span className="ml-auto shrink-0 text-[11px] tabular-nums text-subtle" title={`${done} de ${total} listas`}>
                      {done}/{total}
                    </span>
                  </span>
                }
                className="pl-row-lane"
              >
                {bars.map((b) => (
                  <Bar key={b.feature.id} b={b} color={c} today={today} onOpen={onOpenFeature} />
                ))}
              </Row>
            )
          })
        ) : (
          <div className="px-6 py-10 text-center text-sm text-muted" style={{ marginLeft: LANE_W }}>
            No hay features en este rango.
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ h, label, children, className }: { h: number; label: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`pl-row flex ${className ?? ''}`} style={{ height: h }}>
      <div className="pl-lane-cell sticky left-0 z-[5] flex shrink-0 items-center px-4" style={{ width: LANE_W }}>
        {label}
      </div>
      <div className="relative shrink-0 grow">{children}</div>
    </div>
  )
}

function RowTitle({ children }: { children: ReactNode }) {
  return <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-subtle">{children}</span>
}

function Bar({ b, color, today, onOpen }: { b: DevBar; color: string; today: string; onOpen: (id: string) => void }) {
  const f = b.feature
  const refYear = today.slice(0, 4)
  const top = 4 + b.row * SUB_H + (SUB_H - BAR_H) / 2
  const pct = pctOf(f)
  const late = isLate(f, today)
  const Icon = f.status === 'hecho' ? Check : f.status === 'bloqueado' ? Ban : late ? AlertTriangle : null
  const tasksDone = f.tasks.filter((t) => t.done).length
  const label = (
    <span className={b.label === 'inside' ? 'pl-bar-text' : b.label === 'right' ? 'pl-bar-out pl-bar-out-r' : 'pl-bar-out pl-bar-out-l'}>{f.title}</span>
  )
  return (
    <Tooltip
      content={
        <span className="flex max-w-72 flex-col gap-0.5 whitespace-normal py-0.5">
          <span className="font-semibold">{f.title}</span>
          <span className="font-normal text-white/75">{rangeLabel(f.start, f.end, refYear)}</span>
          <span className="font-normal text-white/75">
            {STATUS_LABEL[f.status]}
            {f.status === 'en_curso' ? ` · ${pct}%` : ''} · {estimateLabel(f.estimateDays)}
          </span>
          {f.tasks.length ? (
            <span className="font-normal text-white/75">
              {tasksDone} de {f.tasks.length} tareas hechas
            </span>
          ) : null}
          {late ? <span className="font-semibold text-amber-300">Atrasada</span> : null}
        </span>
      }
    >
      <button
        type="button"
        className="pl-bar dv-bar"
        data-status={f.status}
        data-late={late ? 'true' : undefined}
        data-dots={b.dots.length ? 'true' : undefined}
        data-clip-start={b.clippedStart ? 'true' : undefined}
        data-clip-end={b.clippedEnd ? 'true' : undefined}
        style={
          {
            left: b.left + 1,
            width: b.width - 2,
            top,
            height: BAR_H,
            '--a': color,
            '--on-a': readableOn(color),
            '--p': `${pct}%`,
          } as CSSProperties
        }
        onClick={() => onOpen(f.id)}
        aria-label={`${f.title}. ${STATUS_LABEL[f.status]}${f.status === 'en_curso' ? ` ${pct}%` : ''}${late ? ', atrasada' : ''}. ${rangeLabel(f.start, f.end, refYear)}.${
          f.tasks.length ? ` ${tasksDone} de ${f.tasks.length} tareas hechas.` : ''
        } Ver detalle`}
      >
        {f.status === 'en_curso' ? <span className="pl-bar-fill" aria-hidden="true" /> : null}
        {Icon && b.width >= 34 ? <Icon size={13} strokeWidth={2.6} className="dv-bar-icon relative shrink-0" aria-hidden="true" /> : null}
        {label}
        {b.dots.length ? (
          <span className="dv-dots" aria-hidden="true">
            {b.dots.map((d, i) => (
              <span key={i} className="dv-dot" data-done={d.done ? 'true' : undefined} style={{ left: d.x - 2.5 - DOT / 2 }} />
            ))}
          </span>
        ) : null}
      </button>
    </Tooltip>
  )
}

