import { Component, type ErrorInfo, type ReactNode } from 'react'
import { House, RotateCw, TriangleAlert, Unplug } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Button } from '@/ui'

export type ErrorFallbackProps = {
  error: Error
  /** Limpia el error y vuelve a intentar renderizar los hijos. */
  reset: () => void
}

type Props = {
  children: ReactNode
  /**
   * Al cambiar (ej. la ruta o la selección), se limpia el error y se vuelve a
   * intentar renderizar. Se compara con Object.is.
   */
  resetKey?: unknown
  /** Qué mostrar en lugar de los hijos rotos. Por defecto, la pantalla completa de error. */
  fallback?: (props: ErrorFallbackProps) => ReactNode
  /** Para registrar el error con contexto (React ya lo deja en consola). */
  onError?: (error: Error, info: ErrorInfo) => void
}

type State = { error: Error | null }

/** Detecta errores de carga de chunks (típico después de un deploy con la pestaña abierta). */
function isChunkLoadError(error: Error): boolean {
  return /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError/i.test(
    `${error.name} ${error.message}`,
  )
}

/**
 * Atrapa errores de render para no dejar la pantalla en blanco.
 *
 * Sin `fallback` muestra la pantalla completa (se usa una sola vez, alrededor de las rutas).
 * Para partes de una pantalla (un nodo, el inspector, un panel) usar `WidgetErrorBoundary`,
 * así un dato roto apaga solo ese pedacito y no desmonta la pizarra entera.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.props.onError?.(error, info)
  }

  componentDidUpdate(prev: Props): void {
    if (!Object.is(prev.resetKey, this.props.resetKey) && this.state.error) this.setState({ error: null })
  }

  private reset = () => this.setState({ error: null })

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const { fallback } = this.props
    return fallback ? fallback({ error, reset: this.reset }) : <FullScreenError error={error} reset={this.reset} />
  }
}

function FullScreenError({ error, reset }: ErrorFallbackProps) {
  const chunk = isChunkLoadError(error)
  return (
    <div role="alert" className="bg-aurora fixed inset-0 grid place-items-center overflow-y-auto px-6 py-10">
      <div
        aria-hidden="true"
        className="bg-dots pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]"
      />
      <div className="glass relative w-full max-w-md rounded-3xl p-8 text-center">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--danger)_14%,transparent)] text-danger">
          <Unplug size={26} />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-fg">
          {chunk ? 'Hay una versión nueva de la pizarra' : 'Algo se desconectó'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {chunk
            ? 'No pudimos cargar esta sección. Recargá la página para traer la última versión.'
            : 'Tuvimos un problema al mostrar esta pantalla. Tus cambios en las pizarras se guardan solos, así que no se perdió nada.'}
        </p>
        {!chunk && error.message ? (
          <p className="mt-4 truncate rounded-lg bg-surface-2 px-3 py-2 font-mono text-[11px] text-subtle" title={error.message}>
            {error.message}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button variant="primary" icon={RotateCw} onClick={() => (chunk ? window.location.reload() : reset())}>
            {chunk ? 'Recargar la página' : 'Reintentar'}
          </Button>
          <Button variant="ghost" icon={House} onClick={() => window.location.assign('/')}>
            Ir al inicio
          </Button>
        </div>
      </div>
    </div>
  )
}

export type WidgetErrorBoundaryProps = {
  children: ReactNode
  /**
   * Qué parte se rompió, en minúscula y con artículo: "el inspector", "el historial".
   * Se usa en el mensaje ("No pudimos mostrar el inspector") y en la consola.
   */
  label: string
  /** Al cambiar (ej. la selección del inspector), se vuelve a intentar renderizar. */
  resetKey?: unknown
  /**
   * `card` (por defecto): tarjetita con el aviso y "Reintentar", para paneles y diálogos.
   * `inline`: una línea compacta, para barras y banners.
   * `hidden`: no muestra nada (avatares de presencia, etiquetas de conexión…).
   */
  variant?: 'card' | 'inline' | 'hidden'
  /** Acciones extra junto a "Reintentar" (ej. "Eliminar elemento"). */
  actions?: ReactNode
  /** Reemplaza el aviso por uno propio (ej. la tarjeta "Elemento dañado" de un nodo). */
  fallback?: (props: ErrorFallbackProps) => ReactNode
  className?: string
}

/**
 * Límite de error local: si un widget falla al renderizar (típicamente por un dato
 * compartido con forma inesperada), se apaga solo ese widget y el resto de la
 * pantalla (con su conexión, historial y deshacer) sigue funcionando.
 */
export function WidgetErrorBoundary({
  children,
  label,
  resetKey,
  variant = 'card',
  actions,
  fallback,
  className,
}: WidgetErrorBoundaryProps) {
  return (
    <ErrorBoundary
      resetKey={resetKey}
      onError={(error) => console.warn(`[pizarra] Falló al mostrar ${label}:`, error)}
      fallback={
        fallback ??
        (({ error, reset }) =>
          variant === 'hidden' ? null : (
            <WidgetErrorNotice label={label} error={error} reset={reset} actions={actions} inline={variant === 'inline'} className={className} />
          ))
      }
    >
      {children}
    </ErrorBoundary>
  )
}

/** Aviso chico de "esta parte falló". Exportado para armar fallbacks propios con el mismo estilo. */
export function WidgetErrorNotice({
  label,
  error,
  reset,
  actions,
  inline = false,
  className,
}: ErrorFallbackProps & { label: string; actions?: ReactNode; inline?: boolean; className?: string }) {
  if (inline) {
    return (
      <div role="alert" className={cn('inline-flex min-w-0 items-center gap-2 text-xs text-muted', className)}>
        <TriangleAlert size={14} className="shrink-0 text-warning" aria-hidden="true" />
        <span className="truncate" title={error.message || undefined}>
          No pudimos mostrar {label}
        </span>
        <Button size="sm" variant="ghost" icon={RotateCw} onClick={reset} className="h-7 px-2">
          Reintentar
        </Button>
        {actions}
      </div>
    )
  }
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-start gap-2 rounded-xl border border-[color-mix(in_oklab,var(--warning)_35%,transparent)] bg-[color-mix(in_oklab,var(--warning)_8%,var(--surface-solid))] p-3 text-left',
        className,
      )}
    >
      <p className="flex items-center gap-2 text-[13px] font-semibold text-fg">
        <TriangleAlert size={15} className="shrink-0 text-warning" aria-hidden="true" />
        No pudimos mostrar {label}
      </p>
      <p className="text-xs leading-relaxed text-muted">
        El resto de la pizarra sigue andando. Si el problema es un dato, podés deshacer o restaurar una versión.
      </p>
      {error.message ? (
        <p className="w-full truncate rounded-md bg-surface-2 px-2 py-1 font-mono text-[10.5px] text-subtle" title={error.message}>
          {error.message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="secondary" icon={RotateCw} onClick={reset}>
          Reintentar
        </Button>
        {actions}
      </div>
    </div>
  )
}
