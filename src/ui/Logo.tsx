import { useId } from 'react'
import { cn } from '@/lib/cn'

/** Marca de Walden: una "W" hecha de nodos conectados. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0f1119" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="none" stroke="white" strokeOpacity="0.08" />
      <path
        d="M14 20 L24 44 L32 28 L40 44 L50 20"
        fill="none"
        stroke={`url(#${id}-g)`}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="14" cy="20" r="4.5" fill="#a78bfa" />
      <circle cx="32" cy="28" r="4.5" fill="#8b9cf8" />
      <circle cx="50" cy="20" r="4.5" fill="#22d3ee" />
    </svg>
  )
}

export function Logo({ size = 32, subtitle = 'Pizarra', className }: { size?: number; subtitle?: string | null; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <LogoMark size={size} />
      <div className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight text-fg">Walden</span>
        {subtitle ? <span className="mt-0.5 text-[11px] font-medium uppercase tracking-[0.14em] text-subtle">{subtitle}</span> : null}
      </div>
    </div>
  )
}
