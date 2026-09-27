import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, motion, type Variants } from 'motion/react'
import {
  ArrowRight,
  Boxes,
  CloudOff,
  Database,
  Plus,
  RotateCw,
  Search,
  SearchX,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Trash,
  Warehouse,
  Waypoints,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { useLocation } from 'wouter'
import type { BoardSummary } from '@shared/types'
import { api, ApiError } from '@/lib/api'
import { useAuth, useRequiredUser } from '@/lib/auth'
import { boardUrl, isTypingTarget } from '@/lib/nav'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { Button, ConfirmDialog, Kbd, Tooltip } from '@/ui'
import { AppHeader } from '@/components/AppHeader'
import { BoardCard, BoardCardSkeleton, type BoardCardActions } from '@/components/BoardCard'
import { BoardSettingsDialog } from '@/components/BoardSettingsDialog'
import { NewBoardDialog } from '@/components/NewBoardDialog'
import { useBoardsList } from './useBoardsList'

/** Resumen del plan: va en su propio chunk (con zod), compartido con /plan. */
const PlanSummaryCard = lazy(() => import('./plan/PlanSummaryCard'))

// ───────────────────────────── Animaciones ─────────────────────────────

const EASE: [number, number, number, number] = [0.2, 0.8, 0.2, 1]

const heroContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
}
const fadeUp: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
}
const gridContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.055, delayChildren: 0.1 } },
}
const gridItem: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease: EASE } },
}

// ───────────────────────────── Ecosistema (hero) ─────────────────────────────

type EcoChip = { label: string; hint: string; color: string; icon: LucideIcon; dashed?: boolean }

const TODAY: EcoChip[] = [
  { label: 'ECOMAP', hint: 'a reemplazar', color: '#f43f5e', icon: Database, dashed: true },
  { label: 'Mercado Libre', hint: 'se sincroniza', color: '#eab308', icon: ShoppingBag },
  { label: 'Tienda Nube', hint: 'se sincroniza', color: '#0ea5e9', icon: Store },
]
const TOMORROW: EcoChip[] = [
  { label: 'Walden ERP', hint: 'núcleo nuevo', color: '#8b5cf6', icon: Boxes },
  { label: 'WMS', hint: 'depósito', color: '#10b981', icon: Warehouse },
  { label: 'Catálogo Mayorista', hint: 'carrito B2B', color: '#d946ef', icon: ShoppingCart },
]

function EcoChipView({ chip }: { chip: EcoChip }) {
  const Icon = chip.icon
  return (
    <li
      className="wp-eco-chip inline-flex h-8 items-center gap-2 rounded-full pl-2 pr-3 text-[13px] font-medium backdrop-blur"
      data-dashed={chip.dashed ? 'true' : undefined}
      style={{ '--c': chip.color } as CSSProperties}
    >
      <span
        className="grid h-5 w-5 place-items-center rounded-full text-white"
        style={{ background: chip.color }}
        aria-hidden="true"
      >
        <Icon size={11} strokeWidth={2.4} />
      </span>
      {chip.label}
      <span className="hidden text-xs font-normal text-subtle sm:inline">· {chip.hint}</span>
    </li>
  )
}

function EcosystemStrip() {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Hoy</span>
        <ul className="flex flex-wrap gap-2">
          {TODAY.map((c) => (
            <EcoChipView key={c.label} chip={c} />
          ))}
        </ul>
      </div>
      <ArrowRight size={18} aria-hidden="true" className="hidden shrink-0 text-subtle lg:block" />
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">Mañana</span>
        <ul className="flex flex-wrap gap-2">
          {TOMORROW.map((c) => (
            <EcoChipView key={c.label} chip={c} />
          ))}
        </ul>
      </div>
    </div>
  )
}

// ───────────────────────────── Página ─────────────────────────────

/** Sin tildes y en minúsculas, para buscar "catalogo" y encontrar "Catálogo". */
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

export function DashboardPage() {
  const me = useRequiredUser()
  const { usersById } = useAuth()
  const [, navigate] = useLocation()
  const { status, boards, error, stale, reload, upsert, remove } = useBoardsList()
  const [query, setQuery] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [editing, setEditing] = useState<BoardSummary | null>(null)
  const [deleting, setDeleting] = useState<BoardSummary | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useDocumentTitle('Pizarras')

  const dialogOpen = newOpen || editing !== null || deleting !== null

  // Atajos: N = nueva pizarra, / = buscar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        setNewOpen(true)
      } else if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialogOpen])

  const online = useMemo(() => {
    const set = new Set<string>()
    for (const b of boards) for (const id of b.activeUsers) set.add(id)
    return set
  }, [boards])

  const totals = useMemo(
    () => boards.reduce((acc, b) => ({ nodes: acc.nodes + b.nodeCount, edges: acc.edges + b.edgeCount }), { nodes: 0, edges: 0 }),
    [boards],
  )

  const filtered = useMemo(() => {
    const q = normalize(query.trim())
    if (!q) return boards
    return boards.filter((b) => normalize(`${b.name} ${b.description}`).includes(q))
  }, [boards, query])

  const openBoard = useCallback((id: string) => navigate(`/b/${encodeURIComponent(id)}`), [navigate])

  const actions = useMemo<BoardCardActions>(
    () => ({
      onEdit: (b) => setEditing(b),
      onDelete: (b) => setDeleting(b),
      onOpenNewTab: (b) => {
        window.open(boardUrl(b.id), '_blank', 'noopener')
      },
      onCopyLink: (b) => {
        const url = boardUrl(b.id)
        if (!navigator.clipboard) {
          toast.error('Tu navegador no permite copiar automáticamente', { description: url })
          return
        }
        navigator.clipboard.writeText(url).then(
          () => toast.success('Enlace copiado', { description: 'Solo lo pueden abrir quienes tienen usuario.' }),
          () => toast.error('No pudimos copiar el enlace', { description: url }),
        )
      },
      onDuplicate: (b) => {
        const id = toast.loading(`Duplicando «${b.name}»…`)
        api.duplicateBoard(b.id).then(
          ({ board }) => {
            upsert(board)
            toast.success('Pizarra duplicada', {
              id,
              description: `Creamos «${board.name}».`,
              action: { label: 'Abrir', onClick: () => openBoard(board.id) },
            })
          },
          (err: unknown) => {
            toast.error('No pudimos duplicar la pizarra', {
              id,
              description: err instanceof ApiError ? err.message : undefined,
            })
          },
        )
      },
    }),
    [upsert, openBoard],
  )

  const onDeleteConfirm = async () => {
    const b = deleting
    if (!b) return
    try {
      await api.deleteBoard(b.id)
      remove(b.id)
      toast.success('Pizarra eliminada', { description: `«${b.name}» ya no está disponible.` })
    } catch (err) {
      // No relanzamos: ConfirmDialog cierra igual y avisamos con un toast.
      toast.error('No pudimos eliminar la pizarra', { description: err instanceof ApiError ? err.message : undefined })
    }
  }

  const onCreated = (board: BoardSummary) => {
    upsert(board)
    setNewOpen(false)
    toast.success('¡Pizarra creada!', { description: `Abriendo «${board.name}»…` })
    openBoard(board.id)
  }

  const onlineOthers = [...online].filter((id) => id !== me.id).length

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg">
      {/* Fondo */}
      <div aria-hidden="true" className="bg-aurora pointer-events-none absolute inset-x-0 top-0 h-[640px] [mask-image:linear-gradient(to_bottom,black_40%,transparent)]" />
      <div
        aria-hidden="true"
        className="bg-dots pointer-events-none absolute inset-x-0 top-0 h-[640px] opacity-70 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]"
      />

      <AppHeader online={online} />

      <main className="relative mx-auto max-w-7xl px-4 pb-20 pt-10 sm:px-6 sm:pt-14 lg:px-8">
        {/* Hero */}
        <motion.section initial="hidden" animate="show" variants={heroContainer} aria-labelledby="dash-hello">
          <motion.div variants={fadeUp}>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted backdrop-blur">
              <Sparkles size={13} className="text-brand" aria-hidden="true" />
              Proyecto Walden · Nuevo ecosistema comercial
            </span>
          </motion.div>
          <motion.h1
            id="dash-hello"
            variants={fadeUp}
            className="mt-5 text-4xl font-semibold tracking-tight text-fg sm:text-5xl lg:text-[56px] lg:leading-[1.05]"
          >
            Hola, <span className="text-gradient-brand">{me.displayName}</span>{' '}
            <span className="wp-wave" role="img" aria-label="saludo">
              👋
            </span>
          </motion.h1>
          <motion.p variants={fadeUp} className="mt-4 max-w-3xl text-base leading-relaxed text-muted sm:text-lg">
            Este es el lugar para diseñar juntos el nuevo ecosistema de Walden: un <strong className="font-semibold text-fg">ERP propio que reemplaza a ECOMAP</strong>,
            con una sincronización más sólida con <strong className="font-semibold text-fg">Mercado Libre</strong> y{' '}
            <strong className="font-semibold text-fg">Tienda Nube</strong>, un <strong className="font-semibold text-fg">WMS</strong> para el depósito
            y un <strong className="font-semibold text-fg">Catálogo Mayorista</strong> con carrito que manda los pedidos directo al ERP.
          </motion.p>
          <motion.div variants={fadeUp} className="mt-6">
            <EcosystemStrip />
          </motion.div>
          <motion.div variants={fadeUp} className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <Tooltip content="Crear una pizarra nueva" shortcut="N" side="bottom">
              <Button variant="primary" size="lg" icon={Plus} onClick={() => setNewOpen(true)}>
                Nueva pizarra
              </Button>
            </Tooltip>
            <dl className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
              <Stat one="pizarra" many="pizarras" value={boards.length} loading={status === 'loading'} />
              <Stat one="elemento" many="elementos" value={totals.nodes} loading={status === 'loading'} icon={Boxes} />
              <Stat one="conexión" many="conexiones" value={totals.edges} loading={status === 'loading'} icon={Waypoints} />
              {onlineOthers > 0 ? (
                <div className="inline-flex items-center gap-2">
                  <span className="wp-live-dot" aria-hidden="true" />
                  <dt className="sr-only">En línea</dt>
                  <dd>
                    <span className="font-semibold text-fg">{onlineOthers}</span> {onlineOthers === 1 ? 'persona' : 'personas'} en línea
                  </dd>
                </div>
              ) : null}
            </dl>
          </motion.div>
        </motion.section>

        {/* Plan del proyecto: desarrollo + implementación */}
        <section aria-label="Plan del proyecto: desarrollo e implementación" className="mt-10">
          <Suspense fallback={<div className="wp-skeleton h-[112px] rounded-3xl" aria-hidden="true" />}>
            <PlanSummaryCard />
          </Suspense>
        </section>

        {/* Pizarras */}
        <section aria-labelledby="boards-title" className="mt-12">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-center gap-3">
              <h2 id="boards-title" className="text-xl font-semibold tracking-tight text-fg">
                Pizarras
              </h2>
              {status === 'ready' ? (
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium tabular-nums text-muted">{boards.length}</span>
              ) : null}
              {stale ? (
                <Tooltip content={error ?? 'Sin conexión'}>
                  <button
                    type="button"
                    onClick={() => void reload()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--warning)_35%,transparent)] bg-[color-mix(in_oklab,var(--warning)_10%,transparent)] px-2.5 py-0.5 text-xs font-medium text-warning-fg"
                  >
                    <WifiOff size={12} aria-hidden="true" />
                    Sin conexión · reintentar
                  </button>
                </Tooltip>
              ) : null}
            </div>
            {boards.length > 0 ? (
              <div className="relative w-full sm:w-72">
                <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-subtle" />
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setQuery('')
                      e.currentTarget.blur()
                    }
                  }}
                  placeholder="Buscar pizarras…"
                  aria-label="Buscar pizarras"
                  className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-10 text-sm text-fg backdrop-blur placeholder:text-subtle transition-colors hover:border-line-strong focus:border-[color-mix(in_oklab,var(--brand)_60%,transparent)] focus:outline-none focus:ring-4 focus:ring-[color-mix(in_oklab,var(--brand)_15%,transparent)] [&::-webkit-search-cancel-button]:hidden"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('')
                      searchRef.current?.focus()
                    }}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 z-10 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-subtle hover:bg-surface-2 hover:text-fg"
                  >
                    <X size={14} />
                  </button>
                ) : (
                  <Kbd className="pointer-events-none absolute right-2.5 top-1/2 z-10 -translate-y-1/2">/</Kbd>
                )}
              </div>
            ) : null}
          </div>

          {status === 'loading' ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Cargando pizarras">
              {Array.from({ length: 6 }, (_, i) => (
                <BoardCardSkeleton key={i} />
              ))}
            </div>
          ) : status === 'error' ? (
            <ErrorState message={error} onRetry={() => void reload()} />
          ) : boards.length === 0 ? (
            <EmptyState onCreate={() => setNewOpen(true)} />
          ) : filtered.length === 0 ? (
            <NoResults query={query} onClear={() => setQuery('')} />
          ) : (
            <motion.ul
              className="relative grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3"
              initial="hidden"
              animate="show"
              variants={gridContainer}
              aria-label="Pizarras"
            >
              {!query ? (
                <motion.li variants={gridItem} layout key="__new">
                  <NewBoardCard onClick={() => setNewOpen(true)} />
                </motion.li>
              ) : null}
              <AnimatePresence mode="popLayout">
                {filtered.map((b) => (
                  <motion.li
                    key={b.id}
                    layout
                    variants={gridItem}
                    exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.2 } }}
                  >
                    <BoardCard board={b} usersById={usersById} meId={me.id} actions={actions} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </motion.ul>
          )}
        </section>
      </main>

      <footer className="relative border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-subtle sm:flex-row sm:px-6 lg:px-8">
          <span>Walden · Pizarra — un proyecto de Sebigus para Walden</span>
          <span className="hidden items-center gap-1.5 sm:inline-flex">
            Atajos: <Kbd>N</Kbd> nueva pizarra · <Kbd>/</Kbd> buscar
          </span>
        </div>
      </footer>

      <NewBoardDialog open={newOpen} onOpenChange={setNewOpen} onCreated={onCreated} />
      <BoardSettingsDialog
        board={editing}
        onOpenChange={(o) => !o && setEditing(null)}
        onSaved={(b) => {
          upsert(b)
          setEditing(null)
          toast.success('Cambios guardados')
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={deleting ? `¿Eliminar «${deleting.name}»?` : 'Eliminar pizarra'}
        description="La pizarra deja de estar disponible para todo el equipo. Si alguien la tiene abierta, se le va a cerrar."
        confirmLabel="Eliminar"
        danger
        icon={Trash}
        onConfirm={onDeleteConfirm}
      />
    </div>
  )
}

// ───────────────────────────── Piezas ─────────────────────────────

function Stat({
  one,
  many,
  value,
  loading,
  icon: Icon,
}: {
  one: string
  many: string
  value: number
  loading: boolean
  icon?: LucideIcon
}) {
  return (
    <div className="inline-flex items-center gap-1.5">
      {Icon ? <Icon size={15} className="text-subtle" aria-hidden="true" /> : null}
      <dt className="sr-only">{many}</dt>
      <dd className="inline-flex items-center gap-1">
        {loading ? (
          <span className="wp-skeleton inline-block h-4 w-6 rounded" aria-hidden="true" />
        ) : (
          <span className="font-semibold tabular-nums text-fg">{value}</span>
        )}
        <span>{!loading && value === 1 ? one : many}</span>
      </dd>
    </div>
  )
}

function NewBoardCard({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="wp-new-card group flex h-full min-h-[190px] w-full flex-col items-center justify-center gap-4 rounded-2xl p-6 text-center sm:min-h-[260px]"
    >
      <span className="wp-new-card-icon bg-gradient-brand grid h-14 w-14 place-items-center rounded-2xl text-white">
        <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
      </span>
      <span>
        <span className="block text-[15px] font-semibold text-fg">Nueva pizarra</span>
        <span className="mt-1 block text-[13px] text-muted">Empezá de cero o desde una plantilla</span>
      </span>
      <Kbd className="hidden opacity-70 transition-opacity group-hover:opacity-100 sm:inline-flex">N</Kbd>
    </button>
  )
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      className="glass relative overflow-hidden rounded-3xl px-6 py-14 text-center"
    >
      <div aria-hidden="true" className="bg-dots absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <div className="relative mx-auto flex max-w-md flex-col items-center">
        <EmptyIllustration />
        <h3 className="mt-6 text-lg font-semibold tracking-tight text-fg">Todavía no hay pizarras</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Creá la primera y empezá a mapear el ecosistema: sistemas de hoy, integraciones, ideas y preguntas.
        </p>
        <Button variant="primary" icon={Plus} className="mt-6" onClick={onCreate}>
          Crear la primera pizarra
        </Button>
      </div>
    </motion.div>
  )
}

/** Tres globitos conectados (decorativo). */
function EmptyIllustration() {
  return (
    <svg width="180" height="96" viewBox="0 0 180 96" aria-hidden="true" className="wp-bob">
      <path d="M44 48 C 70 48 70 24 90 24" strokeOpacity="0.55" strokeWidth="2" fill="none" strokeDasharray="4 5" style={{ stroke: 'var(--brand)' }} />
      <path d="M90 24 C 110 24 110 60 136 60" strokeOpacity="0.55" strokeWidth="2" fill="none" strokeDasharray="4 5" style={{ stroke: 'var(--brand-2)' }} />
      <rect x="8" y="30" width="44" height="36" rx="12" fill="#f43f5e" fillOpacity="0.85" />
      <rect x="68" y="6" width="44" height="36" rx="12" fill="#8b5cf6" />
      <rect x="128" y="42" width="44" height="36" rx="12" fill="#10b981" fillOpacity="0.85" />
      <circle cx="23" cy="44" r="5" fill="white" fillOpacity="0.6" />
      <circle cx="83" cy="20" r="5" fill="white" fillOpacity="0.6" />
      <circle cx="143" cy="56" r="5" fill="white" fillOpacity="0.6" />
      <rect x="32" y="41" width="14" height="5" rx="2.5" fill="white" fillOpacity="0.5" />
      <rect x="92" y="17" width="14" height="5" rx="2.5" fill="white" fillOpacity="0.5" />
      <rect x="152" y="53" width="14" height="5" rx="2.5" fill="white" fillOpacity="0.5" />
    </svg>
  )
}

function NoResults({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-line-strong px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-surface-2 text-subtle">
        <SearchX size={22} aria-hidden="true" />
      </span>
      <h3 className="mt-4 text-base font-semibold text-fg">No encontramos pizarras con «{query.trim()}»</h3>
      <p className="mt-1 text-sm text-muted">Probá con otra palabra o revisá cómo está escrita.</p>
      <Button variant="secondary" size="sm" className="mt-5" onClick={onClear}>
        Limpiar búsqueda
      </Button>
    </div>
  )
}

function ErrorState({ message, onRetry }: { message: string | null; onRetry: () => void }) {
  return (
    <div role="alert" className="glass flex flex-col items-center rounded-3xl px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--danger)_14%,transparent)] text-danger">
        <CloudOff size={22} aria-hidden="true" />
      </span>
      <h3 className="mt-4 text-base font-semibold text-fg">No pudimos cargar las pizarras</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{message ?? 'Revisá tu conexión y probá de nuevo.'}</p>
      <Button variant="secondary" icon={RotateCw} className="mt-5" onClick={onRetry}>
        Reintentar
      </Button>
      <p className="mt-3 text-xs text-subtle">Igual lo reintentamos solos cada 30 segundos.</p>
    </div>
  )
}
