import type { ReactElement, ReactNode } from 'react'
import * as T from '@radix-ui/react-tooltip'
import { Kbd } from './Kbd'

/** Montar una vez cerca de la raíz de la app. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <T.Provider delayDuration={350} skipDelayDuration={150}>
      {children}
    </T.Provider>
  )
}

export type TooltipProps = {
  content: ReactNode
  shortcut?: string
  side?: 'top' | 'bottom' | 'left' | 'right'
  align?: 'start' | 'center' | 'end'
  disabled?: boolean
  /** Debe ser un único elemento que acepte ref (botón, span…). */
  children: ReactElement
}

export function Tooltip({ content, shortcut, side = 'top', align = 'center', disabled, children }: TooltipProps) {
  if (!content || disabled) return children
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={8}
          className="z-[1000] flex animate-fade-in items-center gap-2 rounded-lg border border-white/10 bg-[#0c0d14]/95 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur"
        >
          {content}
          {shortcut ? <Kbd className="border-white/15 bg-white/10 text-white/80">{shortcut}</Kbd> : null}
        </T.Content>
      </T.Portal>
    </T.Root>
  )
}
