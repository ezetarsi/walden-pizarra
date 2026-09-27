import { AnimatedLogoMark } from './AnimatedLogoMark'

/**
 * Pantalla de carga a pantalla completa (mientras se verifica la sesión).
 * Aparece con un pequeño retraso para no "parpadear" cuando la carga es instantánea.
 */
export function SplashScreen({ label = 'Preparando la pizarra…' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="wp-splash bg-aurora fixed inset-0 z-50 grid place-items-center">
      <div
        aria-hidden="true"
        className="bg-dots pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_center,black,transparent_65%)]"
      />
      <div className="relative flex flex-col items-center gap-6">
        <div className="relative">
          <span className="wp-splash-halo" aria-hidden="true" />
          <span className="wp-splash-ring" aria-hidden="true" />
          <AnimatedLogoMark size={72} className="relative drop-shadow-[0_12px_30px_rgba(139,92,246,0.45)]" />
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-sm font-semibold tracking-tight text-fg">Walden · Pizarra</span>
          <span className="text-xs text-subtle">{label}</span>
        </div>
      </div>
    </div>
  )
}
