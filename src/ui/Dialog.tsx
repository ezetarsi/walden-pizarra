import { useState, type ReactNode } from 'react'
import * as D from '@radix-ui/react-dialog'
import { X, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Button } from './Button'

const SIZES = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' } as const

export type DialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  icon?: LucideIcon
  size?: keyof typeof SIZES
  children?: ReactNode
  /** Botones al pie (alineados a la derecha). */
  footer?: ReactNode
  className?: string
  /** Radix: se llama al abrir, antes de mover el foco (con `e.preventDefault()` se maneja a mano). */
  onOpenAutoFocus?: (e: Event) => void
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  icon: Icon,
  size = 'md',
  children,
  footer,
  className,
  onOpenAutoFocus,
}: DialogProps) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[900] animate-fade-in bg-black/55 backdrop-blur-[3px]" />
        <D.Content
          onOpenAutoFocus={onOpenAutoFocus}
          className={cn(
            'glass fixed left-1/2 top-1/2 z-[901] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 animate-pop-in rounded-2xl p-6',
            'bg-surface-solid focus:outline-none',
            SIZES[size],
            className,
          )}
        >
          <div className="mb-5 flex items-start gap-3 pr-8">
            {Icon ? (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_16%,transparent)] text-brand">
                <Icon size={20} />
              </div>
            ) : null}
            <div className="min-w-0">
              <D.Title className="text-lg font-semibold tracking-tight text-fg">{title}</D.Title>
              {description ? (
                <D.Description className="mt-1 text-sm leading-relaxed text-muted">{description}</D.Description>
              ) : (
                <D.Description className="sr-only">{typeof title === 'string' ? title : 'Diálogo'}</D.Description>
              )}
            </div>
          </div>
          {children}
          {footer ? <div className="mt-6 flex items-center justify-end gap-2">{footer}</div> : null}
          <D.Close
            className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-surface-2 hover:text-fg"
            aria-label="Cerrar"
          >
            <X size={16} />
          </D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

export type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  icon?: LucideIcon
  /** Puede ser async: el botón muestra "cargando" hasta que termine y luego cierra. */
  onConfirm: () => void | Promise<void>
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = false,
  icon,
  onConfirm,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={title}
      description={description}
      icon={icon}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            loading={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm()
                onOpenChange(false)
              } finally {
                setBusy(false)
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  )
}
