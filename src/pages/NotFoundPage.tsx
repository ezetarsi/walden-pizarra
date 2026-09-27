import { motion } from 'motion/react'
import { ArrowLeft, House } from 'lucide-react'
import { useLocation } from 'wouter'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { Button, Logo } from '@/ui'

/** 404 amigable: "Esta página no está en el mapa". */
export function NotFoundPage() {
  const [, navigate] = useLocation()
  useDocumentTitle('Página no encontrada')
  return (
    <div className="bg-aurora relative grid min-h-dvh place-items-center overflow-hidden px-6 py-12">
      <div
        aria-hidden="true"
        className="bg-dots pointer-events-none absolute inset-0 opacity-80 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]"
      />
      <div className="absolute left-6 top-6">
        <Logo size={32} />
      </div>
      <motion.main
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.2, 0.8, 0.2, 1] }}
        className="relative flex max-w-md flex-col items-center text-center"
      >
        <LostMap />
        <p className="text-gradient-brand mt-2 text-7xl font-bold tracking-tighter sm:text-8xl" aria-hidden="true">
          404
        </p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-fg">Esta página no está en el mapa</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          Puede que el enlace esté mal escrito o que la pizarra se haya movido. Volvé al inicio y seguimos desde ahí.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
          <Button variant="primary" icon={House} onClick={() => navigate('/')}>
            Ir al inicio
          </Button>
          {window.history.length > 1 ? (
            <Button variant="ghost" icon={ArrowLeft} onClick={() => window.history.back()}>
              Volver atrás
            </Button>
          ) : null}
        </div>
      </motion.main>
    </div>
  )
}

/** Dos globos con la conexión cortada y un signo de pregunta flotando. */
function LostMap() {
  return (
    <svg width="220" height="110" viewBox="0 0 220 110" aria-hidden="true">
      <path d="M62 62 C 86 62 90 40 104 40" strokeWidth="2.5" strokeLinecap="round" fill="none" strokeDasharray="5 6" style={{ stroke: 'var(--brand)' }} />
      <path d="M124 76 C 138 76 142 58 158 58" strokeWidth="2.5" strokeLinecap="round" fill="none" strokeDasharray="5 6" style={{ stroke: 'var(--brand-2)' }} />
      <rect x="10" y="40" width="56" height="44" rx="14" fill="#8b5cf6" />
      <circle cx="28" cy="56" r="6" fill="white" fillOpacity="0.6" />
      <rect x="38" y="53" width="20" height="6" rx="3" fill="white" fillOpacity="0.5" />
      <rect x="10" y="68" width="30" height="5" rx="2.5" fill="white" fillOpacity="0.3" transform="translate(8 0)" />
      <rect x="154" y="36" width="56" height="44" rx="14" fill="#06b6d4" />
      <circle cx="172" cy="52" r="6" fill="white" fillOpacity="0.6" />
      <rect x="182" y="49" width="20" height="6" rx="3" fill="white" fillOpacity="0.5" />
      <rect x="162" y="64" width="30" height="5" rx="2.5" fill="white" fillOpacity="0.3" />
      <g className="wp-bob">
        <circle cx="114" cy="30" r="17" style={{ fill: 'var(--surface-solid)', stroke: 'var(--line-strong)' }} />
        <text x="114" y="37" textAnchor="middle" fontSize="20" fontWeight="700" style={{ fill: 'var(--fg)' }}>
          ?
        </text>
      </g>
    </svg>
  )
}
