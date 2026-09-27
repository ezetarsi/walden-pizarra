import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { CalendarRange, LayoutGrid, type LucideIcon } from 'lucide-react'
import { Link, useLocation } from 'wouter'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/cn'
import { Logo } from '@/ui'
import { TeamAvatars } from './TeamAvatars'
import { ThemeToggle } from './ThemeToggle'
import { UserMenu } from './UserMenu'

type Tab = { href: string; label: string; icon: LucideIcon; match: (path: string) => boolean }

const TABS: Tab[] = [
  { href: '/', label: 'Pizarras', icon: LayoutGrid, match: (p) => p === '/' },
  { href: '/plan', label: 'Plan', icon: CalendarRange, match: (p) => p === '/plan' || p.startsWith('/plan/') },
]

const EMPTY = new Set<string>()

/**
 * Header del shell (dashboard y plan): logo, pestañas Pizarras / Plan, equipo, tema y usuario.
 * Se vuelve "vidrio" con borde al scrollear.
 */
export function AppHeader({ online = EMPTY }: { online?: ReadonlySet<string> }) {
  const { users } = useAuth()
  const [location] = useLocation()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className="wp-header sticky top-0 z-40" data-scrolled={scrolled ? 'true' : 'false'}>
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
        <Link href="/" className="shrink-0 rounded-xl" aria-label="Walden Pizarra · Inicio">
          <Logo size={34} />
        </Link>
        <nav aria-label="Secciones" className="ml-1 sm:ml-4">
          <ul className="flex items-center gap-0.5 rounded-xl border border-line bg-surface p-0.5 backdrop-blur">
            {TABS.map((t) => {
              const active = t.match(location)
              const Icon = t.icon
              return (
                <li key={t.href} className="relative">
                  <Link
                    href={t.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative z-10 inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-medium transition-colors sm:px-3',
                      active ? 'text-fg' : 'text-muted hover:text-fg',
                    )}
                  >
                    <Icon size={15} aria-hidden="true" className={cn('hidden min-[400px]:block', active && 'text-brand')} />
                    {t.label}
                  </Link>
                  {active ? (
                    <motion.span
                      layoutId="wp-nav-pill"
                      aria-hidden="true"
                      className="absolute inset-0 rounded-[10px] bg-surface-solid shadow-sm ring-1 ring-line"
                      transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                    />
                  ) : null}
                </li>
              )
            })}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-3">
          <div className="hidden sm:block">
            <TeamAvatars users={users} online={online} />
          </div>
          <div className="hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  )
}
