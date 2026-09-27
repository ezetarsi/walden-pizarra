import type { ReactNode } from 'react'
import * as P from '@radix-ui/react-popover'
import { cn } from '@/lib/cn'

export const Popover = P.Root
export const PopoverTrigger = P.Trigger
export const PopoverAnchor = P.Anchor
export const PopoverClose = P.Close

export function PopoverContent({
  children,
  side = 'bottom',
  align = 'center',
  sideOffset = 8,
  className,
  onOpenAutoFocus,
}: {
  children: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  className?: string
  onOpenAutoFocus?: (e: Event) => void
}) {
  return (
    <P.Portal>
      <P.Content
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        onOpenAutoFocus={onOpenAutoFocus}
        className={cn('glass z-[1000] animate-pop-in rounded-xl p-3 text-sm focus:outline-none', className)}
      >
        {children}
      </P.Content>
    </P.Portal>
  )
}
