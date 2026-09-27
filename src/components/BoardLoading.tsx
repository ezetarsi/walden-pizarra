import { AnimatedLogoMark } from './AnimatedLogoMark'

/**
 * Fallback mientras se descarga el código del lienzo (React Flow + Yjs).
 * Imita el layout de la pizarra (barra superior y dock) para que la transición sea suave.
 */
export function BoardLoading() {
  return (
    <div role="status" aria-live="polite" className="wp-splash fixed inset-0 overflow-hidden bg-bg">
      <div aria-hidden="true" className="bg-dots absolute inset-0 opacity-90" />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(60rem_30rem_at_50%_-10%,color-mix(in_oklab,var(--brand)_12%,transparent),transparent_70%)]"
      />
      {/* Barra superior */}
      <div aria-hidden="true" className="glass absolute left-3 right-3 top-3 flex h-14 items-center gap-3 rounded-2xl px-3">
        <div className="wp-skeleton h-8 w-8 rounded-lg" />
        <div className="wp-skeleton h-4 w-40 rounded-md" />
        <div className="ml-auto flex items-center gap-2">
          <div className="wp-skeleton h-7 w-7 rounded-full" />
          <div className="wp-skeleton h-7 w-7 rounded-full" />
          <div className="wp-skeleton hidden h-8 w-24 rounded-lg sm:block" />
        </div>
      </div>
      {/* Dock */}
      <div
        aria-hidden="true"
        className="glass absolute bottom-4 left-1/2 flex h-14 -translate-x-1/2 items-center gap-2 rounded-2xl px-3"
      >
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="wp-skeleton h-9 w-9 rounded-xl" />
        ))}
      </div>
      <div className="absolute inset-0 grid place-items-center">
        <div className="flex flex-col items-center gap-4">
          <AnimatedLogoMark size={56} className="drop-shadow-[0_10px_26px_rgba(139,92,246,0.45)]" />
          <span className="text-sm text-muted">Abriendo la pizarra…</span>
        </div>
      </div>
    </div>
  )
}
