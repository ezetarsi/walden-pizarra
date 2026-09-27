import { useId } from 'react'
import { cn } from '@/lib/cn'

/**
 * Versión animada de LogoMark (misma geometría): la "W" se dibuja, se sostiene y
 * se borra en loop, y los nodos laten en secuencia. Con movimiento reducido queda estática.
 */
export function AnimatedLogoMark({ size = 64, className }: { size?: number; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={cn('block', className)} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0f1119" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="none" stroke="white" strokeOpacity="0.1" />
      <path
        d="M14 20 L24 44 L32 28 L40 44 L50 20"
        fill="none"
        stroke="white"
        strokeOpacity="0.07"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="wp-alm-path"
        pathLength={100}
        d="M14 20 L24 44 L32 28 L40 44 L50 20"
        fill="none"
        stroke={`url(#${id}-g)`}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle className="wp-alm-dot" cx="14" cy="20" r="4.5" fill="#a78bfa" />
      <circle className="wp-alm-dot" style={{ animationDelay: '0.35s' }} cx="32" cy="28" r="4.5" fill="#8b9cf8" />
      <circle className="wp-alm-dot" style={{ animationDelay: '0.7s' }} cx="50" cy="20" r="4.5" fill="#22d3ee" />
    </svg>
  )
}
