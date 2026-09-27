import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/lib/theme'
import { IconButton } from '@/ui'

/** Botón rápido para alternar tema claro/oscuro. */
export function ThemeToggle({ tooltipSide = 'bottom' }: { tooltipSide?: 'top' | 'bottom' | 'left' | 'right' }) {
  const { theme, toggleTheme } = useTheme()
  const dark = theme === 'dark'
  return (
    <IconButton
      icon={dark ? Sun : Moon}
      label={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      onClick={toggleTheme}
      size="md"
      tooltipSide={tooltipSide}
    />
  )
}
