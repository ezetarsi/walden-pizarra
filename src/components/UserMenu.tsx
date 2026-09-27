import { useState } from 'react'
import { ChevronDown, KeyRound, LogOut, Moon, Sun } from 'lucide-react'
import { toast } from 'sonner'
import { useLocation } from 'wouter'
import { useAuth } from '@/lib/auth'
import { useTheme } from '@/lib/theme'
import { Avatar, Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from '@/ui'
import { ChangePasswordDialog } from './ChangePasswordDialog'

/** Menú del usuario: cambiar contraseña, tema claro/oscuro y cerrar sesión. */
export function UserMenu() {
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const [, navigate] = useLocation()
  const [pwOpen, setPwOpen] = useState(false)
  if (!user) return null

  const onLogout = async () => {
    try {
      await logout()
      toast('Cerraste sesión', { description: '¡Hasta la próxima!' })
    } catch {
      // logout() limpia la sesión local igual; el servidor la vence sola.
    }
    navigate('/login', { replace: true })
  }

  return (
    <>
      <Dropdown>
        <DropdownTrigger asChild>
          <button
            type="button"
            aria-label={`Menú de ${user.displayName}`}
            className="group inline-flex h-10 items-center gap-2 rounded-xl border border-transparent py-1 pl-1 pr-2 transition-colors hover:border-line hover:bg-surface-2 data-[state=open]:border-line data-[state=open]:bg-surface-2"
          >
            <Avatar user={user} size="sm" />
            <span className="hidden max-w-[120px] truncate text-sm font-medium text-fg sm:inline">{user.displayName}</span>
            <ChevronDown
              size={15}
              aria-hidden="true"
              className="text-subtle transition-transform group-data-[state=open]:rotate-180"
            />
          </button>
        </DropdownTrigger>
        <DropdownContent className="w-64">
          <div className="flex items-center gap-3 px-2.5 pb-2.5 pt-2">
            <Avatar user={user} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-fg">{user.displayName}</p>
              <p className="truncate text-xs text-muted">{user.role || `@${user.username}`}</p>
            </div>
          </div>
          <DropdownSeparator />
          <DropdownItem icon={KeyRound} onSelect={() => setPwOpen(true)}>
            Cambiar contraseña
          </DropdownItem>
          <DropdownItem
            icon={theme === 'dark' ? Sun : Moon}
            onSelect={(e) => {
              // Dejamos el menú abierto para ver el cambio al instante.
              e.preventDefault()
              toggleTheme()
            }}
          >
            {theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
          </DropdownItem>
          <DropdownSeparator />
          <DropdownItem icon={LogOut} danger onSelect={() => void onLogout()}>
            Cerrar sesión
          </DropdownItem>
        </DropdownContent>
      </Dropdown>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} username={user.username} />
    </>
  )
}
