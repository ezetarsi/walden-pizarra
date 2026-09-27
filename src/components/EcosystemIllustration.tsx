import { useId, type CSSProperties } from 'react'
import { motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from 'motion/react'
import { Boxes, Database, ShoppingBag, ShoppingCart, Store, Warehouse, type LucideIcon } from 'lucide-react'

/**
 * Ilustración animada del ecosistema para el login: los sistemas de hoy (ECOMAP,
 * Mercado Libre, Tienda Nube) fluyen hacia el nuevo Walden ERP, con el WMS y el
 * Catálogo Mayorista alrededor. Coordenadas en un lienzo de 640×520; los globos son
 * HTML posicionados en % y dimensionados con unidades de contenedor (cqw) para que
 * todo escale junto. Con movimiento reducido no hay partículas ni flotación.
 */

const W = 640
const H = 520
const CORE = { x: 320, y: 260 }
const CORE_COLOR = '#8b5cf6'

type SystemBubble = {
  id: string
  x: number
  y: number
  title: string
  status: string
  icon: LucideIcon
  color: string
  dashed?: boolean
  muted?: boolean
  dur: number
  delay: number
}

const BUBBLES: SystemBubble[] = [
  { id: 'ecomap', x: 100, y: 120, title: 'ECOMAP', status: 'A reemplazar', icon: Database, color: '#f43f5e', dashed: true, muted: true, dur: 7.5, delay: 0 },
  { id: 'ml', x: 100, y: 260, title: 'Mercado Libre', status: 'Externa · sync', icon: ShoppingBag, color: '#eab308', dur: 8, delay: -2.5 },
  { id: 'tn', x: 100, y: 400, title: 'Tienda Nube', status: 'Externa · sync', icon: Store, color: '#0ea5e9', dur: 7, delay: -4.2 },
  { id: 'wms', x: 540, y: 160, title: 'WMS', status: 'Nuevo · depósito', icon: Warehouse, color: '#10b981', dur: 7.8, delay: -1.2 },
  { id: 'catalogo', x: 540, y: 360, title: 'Catálogo Mayorista', status: 'Nuevo · B2B', icon: ShoppingCart, color: '#d946ef', dur: 8.4, delay: -3.4 },
]

type Particle = { dur: number; begin: number; reverse?: boolean; r?: number }

type FlowEdge = {
  id: string
  d: string
  from: { x: number; y: number }
  to: { x: number; y: number }
  color: string
  /** Trazo punteado que "marcha" (se usa para "reemplaza"). */
  dash?: string
  particles: Particle[]
  label: { text: string; x: number; y: number }
}

const EDGES: FlowEdge[] = [
  {
    id: 'ecomap',
    d: 'M 160 120 C 235 120 255 215 320 260',
    from: { x: 160, y: 120 },
    to: CORE,
    color: '#f43f5e',
    dash: '6 4',
    particles: [{ dur: 4.2, begin: 0, r: 2.6 }],
    label: { text: 'reemplaza', x: 237, y: 164 },
  },
  {
    id: 'ml',
    d: 'M 160 260 L 320 260',
    from: { x: 160, y: 260 },
    to: CORE,
    color: '#06b6d4',
    particles: [
      { dur: 2.6, begin: 0 },
      { dur: 2.6, begin: -1.3 },
      { dur: 3.1, begin: -0.6, reverse: true, r: 2.6 },
    ],
    label: { text: 'sync', x: 199, y: 260 },
  },
  {
    id: 'tn',
    d: 'M 160 400 C 235 400 255 305 320 260',
    from: { x: 160, y: 400 },
    to: CORE,
    color: '#06b6d4',
    particles: [
      { dur: 3, begin: -0.4 },
      { dur: 3, begin: -1.9 },
      { dur: 3.4, begin: -1.1, reverse: true, r: 2.6 },
    ],
    label: { text: 'sync', x: 237, y: 356 },
  },
  {
    id: 'wms',
    d: 'M 320 260 C 385 215 405 160 480 160',
    from: CORE,
    to: { x: 480, y: 160 },
    color: CORE_COLOR,
    particles: [
      { dur: 2.8, begin: -0.2 },
      { dur: 2.8, begin: -1.6 },
    ],
    label: { text: 'stock', x: 410, y: 182 },
  },
  {
    id: 'catalogo',
    d: 'M 480 360 C 405 360 385 305 320 260',
    from: { x: 480, y: 360 },
    to: CORE,
    color: '#d946ef',
    particles: [
      { dur: 2.9, begin: -0.9 },
      { dur: 2.9, begin: -2.3 },
    ],
    label: { text: 'pedidos', x: 410, y: 338 },
  },
]

type Note = { id: string; x: number; y: number; text: string; emoji: string; color: string; rot: number; dur: number; delay: number }

const NOTES: Note[] = [
  { id: 'q', x: 320, y: 60, emoji: '❓', text: '¿Cómo migramos los datos de ECOMAP?', color: '#0ea5e9', rot: -2, dur: 9, delay: -1 },
  { id: 'i', x: 320, y: 462, emoji: '💡', text: 'Stock unificado en tiempo real', color: '#eab308', rot: 2, dur: 8, delay: -3 },
]

type Cursor = { id: string; label: string; color: string; anim: string; x0: string; y0: string }

/** Cursores de "alguien del equipo" (roles genéricos: nunca nombres de usuarios reales). */
const CURSORS: Cursor[] = [
  { id: 'a', label: 'Operaciones', color: '#f59e0b', anim: 'eco-cursor-a', x0: '32cqw', y0: '62.5cqw' },
  { id: 'b', label: 'Comercial', color: '#10b981', anim: 'eco-cursor-b', x0: '70.6cqw', y0: '14.4cqw' },
]

const pct = (v: number, total: number) => `${(v / total) * 100}%`

type CSSVars = CSSProperties & Record<`--${string}`, string | number>

export function EcosystemIllustration({ px, py }: { px?: MotionValue<number>; py?: MotionValue<number> }) {
  const reduce = useReducedMotion() ?? false
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const zero = useMotionValue(0)
  const sx = px ?? zero
  const sy = py ?? zero
  // Parallax: el mapa se mueve poco; notas y cursores (más "cerca") un poco más.
  const stageX = useTransform(sx, (v) => v * 9)
  const stageY = useTransform(sy, (v) => v * 7)
  const nearX = useTransform(sx, (v) => v * 18)
  const nearY = useTransform(sy, (v) => v * 14)

  return (
    <div
      className="eco-stage w-full select-none"
      role="img"
      aria-label="Mapa del ecosistema: ECOMAP, Mercado Libre y Tienda Nube conectados al nuevo Walden ERP, junto al WMS y al Catálogo Mayorista."
    >
      <motion.div className="absolute inset-0" style={{ x: stageX, y: stageY }}>
        <svg className="eco-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <defs>
            <filter id={`${uid}-glow`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.6" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            {EDGES.map((e) => (
              <linearGradient
                key={e.id}
                id={`${uid}-g-${e.id}`}
                gradientUnits="userSpaceOnUse"
                x1={e.from.x}
                y1={e.from.y}
                x2={e.to.x}
                y2={e.to.y}
              >
                <stop offset="0" stopColor={e.color} stopOpacity="0.85" />
                <stop offset="1" stopColor={e.to === CORE ? CORE_COLOR : e.color} stopOpacity="0.55" />
              </linearGradient>
            ))}
          </defs>

          {EDGES.map((e) => (
            <g key={e.id}>
              {/* Halo suave bajo la línea */}
              <path d={e.d} fill="none" stroke={e.color} strokeOpacity="0.12" strokeWidth="8" strokeLinecap="round" />
              <path
                d={e.d}
                fill="none"
                stroke={`url(#${uid}-g-${e.id})`}
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={e.dash}
                className={e.dash && !reduce ? 'eco-flow' : undefined}
              />
              {!reduce
                ? e.particles.map((p, i) => (
                    <circle key={i} r={p.r ?? 3.2} fill={e.color} filter={`url(#${uid}-glow)`} opacity="0">
                      <animateMotion
                        dur={`${p.dur}s`}
                        begin={`${p.begin}s`}
                        repeatCount="indefinite"
                        path={e.d}
                        calcMode="linear"
                        keyPoints={p.reverse ? '1;0' : '0;1'}
                        keyTimes="0;1"
                      />
                      <animate
                        attributeName="opacity"
                        values="0;1;1;0"
                        keyTimes="0;0.15;0.8;1"
                        dur={`${p.dur}s`}
                        begin={`${p.begin}s`}
                        repeatCount="indefinite"
                      />
                    </circle>
                  ))
                : null}
            </g>
          ))}
        </svg>

        <div className="eco-layer" aria-hidden="true">
          {/* Núcleo: Walden ERP */}
          <div className="eco-core">
            <span className="eco-core-halo" />
            <span className="eco-core-orbit" />
            <span className="eco-core-ring" />
            <div className="eco-core-body">
              <span className="eco-core-icon bg-gradient-brand">
                <Boxes size="1.5em" strokeWidth={2} />
              </span>
              <span className="eco-core-title">Walden ERP</span>
              <span className="eco-core-sub">Nuevo núcleo</span>
            </div>
          </div>

          {/* Etiquetas de las conexiones */}
          {EDGES.map((e) => (
            <span
              key={e.id}
              className="eco-label"
              style={{ left: pct(e.label.x, W), top: pct(e.label.y, H), '--c': e.color } as CSSVars}
            >
              {e.label.text}
            </span>
          ))}

          {/* Globos de sistemas */}
          {BUBBLES.map((b) => {
            const Icon = b.icon
            return (
              <div
                key={b.id}
                className="eco-node"
                data-dashed={b.dashed ? 'true' : undefined}
                data-muted={b.muted ? 'true' : undefined}
                style={{ left: pct(b.x, W), top: pct(b.y, H), '--c': b.color } as CSSVars}
              >
                <div className="eco-node-inner" style={{ '--dur': `${b.dur}s`, '--delay': `${b.delay}s` } as CSSVars}>
                  <span className="eco-node-icon">
                    <Icon size="1.25em" strokeWidth={2.2} />
                  </span>
                  <span className="eco-node-title">{b.title}</span>
                  <span className="eco-node-status">{b.status}</span>
                </div>
              </div>
            )
          })}
        </div>
      </motion.div>

      {/* Capa "cercana": notas y cursores del equipo */}
      <motion.div className="eco-layer" style={{ x: nearX, y: nearY }} aria-hidden="true">
        {NOTES.map((n) => (
          <div
            key={n.id}
            className="eco-note"
            style={{ left: pct(n.x, W), top: pct(n.y, H), '--c': n.color, '--rot': `${n.rot}deg` } as CSSVars}
          >
            <div className="eco-note-inner" style={{ '--dur': `${n.dur}s`, '--delay': `${n.delay}s` } as CSSVars}>
              <span aria-hidden="true">{n.emoji}</span>
              <span>{n.text}</span>
            </div>
          </div>
        ))}
        {CURSORS.map((c) => (
          <div
            key={c.id}
            className="eco-cursor"
            style={{ '--c': c.color, '--anim': c.anim, '--x0': c.x0, '--y0': c.y0 } as CSSVars}
          >
            <svg width="1.15em" height="1.55em" viewBox="0 0 13 18" style={{ display: 'block', overflow: 'visible' }}>
              <path
                d="M1 1 L1 15.2 L4.9 11.6 L7.6 17.2 L10.2 16 L7.6 10.5 L12.6 10.5 Z"
                fill={c.color}
                stroke="white"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>
            <span className="eco-cursor-label">{c.label}</span>
          </div>
        ))}
      </motion.div>
    </div>
  )
}
