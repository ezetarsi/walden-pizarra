import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { daysBetween } from '@shared/plan'
import type { DevDoc } from '@shared/dev'
import { burnSeries, niceTicks, type BurnPoint } from '../devModel'
import { fmtDay, fmtMonth } from '../model'

const H = 168
const PAD = { l: 30, r: 12, t: 22, b: 24 }

const fmtN = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 })

/**
 * Burn-up compacto (SVG plano): días de trabajo planificados vs. terminados, acumulados.
 * Planificado punteado y neutro; hecho sólido con el color de la marca. Marca hoy y el arranque.
 */
export function BurnUp({ doc, today }: { doc: DevDoc; today: string }) {
  const s = useMemo(() => burnSeries(doc, today), [doc, today])
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.clientWidth)
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const refYear = today.slice(0, 4)
  const span = Math.max(1, daysBetween(s.start, s.end))
  const innerW = Math.max(0, w - PAD.l - PAD.r)
  const innerH = H - PAD.t - PAD.b
  const ticks = niceTicks(s.total, 3)
  const yMax = ticks[ticks.length - 1] || 1
  const x = (d: string) => PAD.l + (Math.max(0, Math.min(span, daysBetween(s.start, d))) / span) * innerW
  const y = (v: number) => PAD.t + innerH - (v / yMax) * innerH
  const path = (pts: BurnPoint[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const donePath = path(s.done)
  const lastDone = s.done[s.done.length - 1]
  const doneArea = `${donePath} L${x(lastDone.date).toFixed(1)},${y(0)} L${x(s.done[0].date).toFixed(1)},${y(0)} Z`

  // Meses (primer día de cada mes dentro del rango).
  const months: string[] = []
  {
    const [y0, m0] = s.start.split('-').map(Number)
    let yy = y0
    let mm = m0 + 1
    for (;;) {
      if (mm > 12) {
        mm = 1
        yy++
      }
      const d = `${yy}-${String(mm).padStart(2, '0')}-01`
      if (d > s.end) break
      months.push(d)
      mm++
    }
  }
  const todayIn = today >= s.start && today <= s.end
  const targetIn = doc.target.date >= s.start && doc.target.date <= s.end
  const gradId = 'dv-burn-grad'

  const summary = `Burn-up en días de trabajo. Hasta hoy (${fmtDay(today, { refYear })}) había ${fmtN(s.plannedNow)} planificados y ${fmtN(
    s.doneNow,
  )} terminados. Para el arranque del ${fmtDay(doc.target.date, { refYear })} hay ${fmtN(s.plannedAtTarget)} planificados; en total, ${fmtN(s.total)}.`

  return (
    <figure className="m-0">
      <div ref={ref} className="relative w-full" style={{ height: H }}>
        {w > 0 ? (
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={summary} className="block overflow-visible">
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--brand)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {/* Grilla y eje Y */}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
                <text x={PAD.l - 6} y={y(t)} dy="0.32em" textAnchor="end" className="dv-axis">
                  {fmtN(t)}
                </text>
              </g>
            ))}
            {/* Eje X: meses */}
            {months.map((d) => (
              <g key={d}>
                <line x1={x(d)} x2={x(d)} y1={PAD.t} y2={y(0) + 4} stroke="var(--line)" strokeWidth={1} />
                <text x={x(d) + 3} y={H - 6} className="dv-axis" textAnchor="start">
                  {fmtMonth(d, 'short')}
                </text>
              </g>
            ))}
            {!months.length || x(months[0]) - PAD.l > 64 ? (
              <text x={PAD.l} y={H - 6} className="dv-axis" textAnchor="start">
                {fmtDay(s.start, { weekday: false })}
              </text>
            ) : null}

            {/* Arranque */}
            {targetIn ? (
              <g>
                <line x1={x(doc.target.date)} x2={x(doc.target.date)} y1={PAD.t - 6} y2={y(0)} className="dv-burn-target" />
                <text x={x(doc.target.date)} y={PAD.t - 10} textAnchor="middle" className="dv-axis dv-axis-strong">
                  Arranque
                </text>
              </g>
            ) : null}

            {/* Planificado */}
            <motion.path
              d={path(s.planned)}
              fill="none"
              className="dv-burn-planned"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.8, ease: [0.2, 0.8, 0.2, 1] }}
            />
            {/* Hecho */}
            <path d={doneArea} fill={`url(#${gradId})`} />
            <motion.path
              d={donePath}
              fill="none"
              className="dv-burn-done"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1], delay: 0.25 }}
            />

            {/* Hoy */}
            {todayIn ? (
              <g>
                <line x1={x(today)} x2={x(today)} y1={PAD.t - 6} y2={y(0)} className="dv-burn-today" />
                <circle cx={x(lastDone.date)} cy={y(lastDone.value)} r={4.5} className="dv-burn-dot" />
                {/* "Hoy" arriba, salvo que choque con "Arranque". */}
                {!targetIn || Math.abs(x(today) - x(doc.target.date)) > 60 ? (
                  <text x={x(today)} y={PAD.t - 10} textAnchor="middle" className="dv-axis dv-axis-brand">
                    Hoy
                  </text>
                ) : null}
              </g>
            ) : null}
          </svg>
        ) : null}
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <svg width="18" height="6" aria-hidden="true">
            <line x1="0" x2="18" y1="3" y2="3" className="dv-burn-planned" />
          </svg>
          Planificado <span className="tabular-nums text-subtle">({fmtN(s.plannedNow)} a hoy)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="18" height="6" aria-hidden="true">
            <line x1="0" x2="18" y1="3" y2="3" className="dv-burn-done" />
          </svg>
          Terminado <span className="tabular-nums text-subtle">({fmtN(s.doneNow)})</span>
        </span>
        <span className="text-subtle">en días de trabajo</span>
      </figcaption>
      <table className="sr-only">
        <caption>Días de trabajo acumulados por fecha</caption>
        <thead>
          <tr>
            <th scope="col">Fecha</th>
            <th scope="col">Planificado</th>
            <th scope="col">Terminado</th>
          </tr>
        </thead>
        <tbody>
          {s.planned.map((p) => {
            // Terminado a esa fecha: el último punto de la serie "hecho" que no la pasa.
            let d: BurnPoint | undefined
            for (const q of s.done) if (q.date <= p.date) d = q
            return (
              <tr key={p.date}>
                <th scope="row">{fmtDay(p.date, { refYear })}</th>
                <td>{fmtN(p.value)}</td>
                <td>{p.date > today ? 'todavía no' : fmtN(d?.value ?? 0)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </figure>
  )
}
