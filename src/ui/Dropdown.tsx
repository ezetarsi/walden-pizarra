import type { ReactNode } from 'react'
import * as DM from '@radix-ui/react-dropdown-menu'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Kbd } from './Kbd'

export const Dropdown = DM.Root
export const DropdownTrigger = DM.Trigger

export function DropdownContent({
  children,
  align = 'end',
  side = 'bottom',
  sideOffset = 8,
  className,
  onCloseAutoFocus,
}: {
  children: ReactNode
  align?: 'start' | 'center' | 'end'
  side?: 'top' | 'bottom' | 'left' | 'right'
  sideOffset?: number
  className?: string
  /** Radix: llamar `e.preventDefault()` evita devolver el foco al disparador (útil si el ítem abre un diálogo). */
  onCloseAutoFocus?: (e: Event) => void
}) {
  return (
    <DM.Portal>
      <DM.Content
        align={align}
        side={side}
        sideOffset={sideOffset}
        collisionPadding={8}
        onCloseAutoFocus={onCloseAutoFocus}
        className={cn('glass z-[1000] min-w-[210px] animate-pop-in rounded-xl p-1.5 text-sm', className)}
      >
        {children}
      </DM.Content>
    </DM.Portal>
  )
}

export function DropdownItem({
  icon: Icon,
  children,
  shortcut,
  danger,
  disabled,
  onSelect,
  className,
}: {
  icon?: LucideIcon
  children: ReactNode
  shortcut?: string
  danger?: boolean
  disabled?: boolean
  onSelect?: (e: Event) => void
  className?: string
}) {
  return (
    <DM.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        'flex h-9 cursor-default select-none items-center gap-2.5 rounded-lg px-2.5 outline-none transition-colors',
        'data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
        danger ? 'text-danger data-[highlighted]:bg-[color-mix(in_oklab,var(--danger)_14%,transparent)]' : 'text-fg data-[highlighted]:bg-surface-2',
        className,
      )}
    >
      {Icon ? <Icon size={15} className={danger ? '' : 'text-muted'} /> : null}
      <span className="flex-1 truncate">{children}</span>
      {shortcut ? <Kbd>{shortcut}</Kbd> : null}
    </DM.Item>
  )
}

export function DropdownSeparator() {
  return <DM.Separator className="-mx-1.5 my-1.5 h-px bg-line" />
}

export function DropdownLabel({ children }: { children: ReactNode }) {
  return <DM.Label className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-subtle">{children}</DM.Label>
}
