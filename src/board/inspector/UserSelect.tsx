import { Check, ChevronDown, UserRound, UserX } from 'lucide-react'
import type { PublicUser } from '@shared/types'
import { Avatar, Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from '@/ui'
import { cn } from '@/lib/cn'

/** Select de usuarios con avatar (responsable, usuario vinculado a una persona). */
export function UserSelect({
  users,
  value,
  onChange,
  placeholder,
  noneLabel,
  ariaLabel,
  id,
}: {
  users: PublicUser[]
  value: string | undefined
  onChange: (id: string | undefined) => void
  placeholder: string
  noneLabel: string
  ariaLabel: string
  id?: string
}) {
  const selected = value ? users.find((u) => u.id === value) : undefined
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <button
          id={id}
          type="button"
          aria-label={`${ariaLabel}: ${selected ? selected.displayName : placeholder}`}
          className="group flex h-11 w-full items-center gap-2.5 rounded-xl border border-line bg-surface-2 pl-2 pr-3 text-left transition-colors hover:border-line-strong hover:bg-surface-3 data-[state=open]:border-[color-mix(in_oklab,var(--brand)_60%,transparent)]"
        >
          {selected ? (
            <Avatar user={selected} size="sm" />
          ) : value ? (
            // Usuario que ya no existe / deshabilitado.
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface-3 text-[11px] font-semibold text-muted">
              ?
            </span>
          ) : (
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-line-strong text-subtle">
              <UserRound size={14} aria-hidden="true" />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className={cn('block truncate text-[13px] font-medium', selected || value ? 'text-fg' : 'text-subtle')}>
              {selected ? selected.displayName : value ? value : placeholder}
            </span>
            {selected?.role ? <span className="block truncate text-[11px] leading-tight text-subtle">{selected.role}</span> : null}
          </span>
          <ChevronDown size={14} className="text-subtle transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
        </button>
      </DropdownTrigger>
      <DropdownContent align="end" className="w-[260px]">
        {users.map((u) => (
          <DropdownItem key={u.id} onSelect={() => onChange(u.id)} className="h-auto py-1.5">
            <span className="flex items-center gap-2.5">
              <Avatar user={u} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{u.displayName}</span>
                {u.role ? <span className="block truncate text-[11px] text-subtle">{u.role}</span> : null}
              </span>
              {u.id === value ? <Check size={15} className="shrink-0 text-brand" aria-label="Elegido" /> : null}
            </span>
          </DropdownItem>
        ))}
        {value ? (
          <>
            <DropdownSeparator />
            <DropdownItem icon={UserX} onSelect={() => onChange(undefined)}>
              {noneLabel}
            </DropdownItem>
          </>
        ) : null}
      </DropdownContent>
    </Dropdown>
  )
}
