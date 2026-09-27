/**
 * Diálogo con los atajos de teclado.
 */
import { Keyboard } from 'lucide-react'
import { Dialog, Kbd } from '@/ui'
import { useCanvasUi } from './canvasUi'
import { MOD } from './utils'

type Row = { keys: string[]; label: string }

const SECTIONS: Array<{ title: string; rows: Row[] }> = [
  {
    title: 'Crear',
    rows: [
      { keys: ['S'], label: 'Sistema' },
      { keys: ['N'], label: 'Nota (idea)' },
      { keys: ['M'], label: 'Módulo' },
      { keys: ['P'], label: 'Persona' },
      { keys: ['Z'], label: 'Zona' },
      { keys: ['T'], label: 'Texto' },
      { keys: ['Doble clic'], label: 'Idea en el lugar' },
    ],
  },
  {
    title: 'Editar',
    rows: [
      { keys: ['Enter'], label: 'Editar texto (o F2)' },
      { keys: ['Supr'], label: 'Eliminar selección' },
      { keys: [MOD, 'D'], label: 'Duplicar' },
      { keys: [MOD, 'C'], label: 'Copiar' },
      { keys: [MOD, 'V'], label: 'Pegar' },
      { keys: [MOD, 'Z'], label: 'Deshacer' },
      { keys: [MOD, '⇧', 'Z'], label: 'Rehacer (o Ctrl+Y)' },
      { keys: ['←↑→↓'], label: 'Mover 1 px (⇧ = 10 px)' },
    ],
  },
  {
    title: 'Seleccionar y navegar',
    rows: [
      { keys: ['V'], label: 'Herramienta selección' },
      { keys: ['H'], label: 'Herramienta mano' },
      { keys: ['Espacio', 'arrastrar'], label: 'Mover la vista' },
      { keys: ['⇧', 'arrastrar'], label: 'Seleccionar con recuadro' },
      { keys: [MOD, 'A'], label: 'Seleccionar todo' },
      { keys: ['Esc'], label: 'Deseleccionar / dejar de seguir' },
      { keys: ['⇧', '1'], label: 'Ajustar todo a la pantalla' },
      { keys: ['⇧', '2'], label: 'Ajustar a la selección' },
      { keys: ['+', '−'], label: 'Acercar / alejar' },
    ],
  },
  {
    title: 'General',
    rows: [
      { keys: [MOD, 'K'], label: 'Buscar y comandos' },
      { keys: ['F6'], label: 'Saltar entre barra, dock, lienzo y panel (⇧ = al revés)' },
      { keys: ['?'], label: 'Esta ayuda' },
      { keys: ['←', '→'], label: 'Presentación: anterior / siguiente' },
    ],
  },
]

export function ShortcutsHelp() {
  const { shortcutsOpen, setShortcutsOpen } = useCanvasUi()
  return (
    <Dialog
      open={shortcutsOpen}
      onOpenChange={setShortcutsOpen}
      icon={Keyboard}
      title="Atajos de teclado"
      description="Para moverte rápido por la pizarra. No funcionan mientras escribís en un campo."
      size="lg"
    >
      <div className="grid max-h-[60vh] gap-x-8 gap-y-5 overflow-y-auto pr-1 sm:grid-cols-2">
        {SECTIONS.map((s) => (
          <section key={s.title}>
            <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-subtle">{s.title}</h3>
            <ul className="flex flex-col gap-1">
              {s.rows.map((r) => (
                <li key={r.label} className="flex items-center justify-between gap-3 rounded-lg px-1.5 py-1 text-sm text-fg hover:bg-surface-2">
                  <span className="text-muted">{r.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {r.keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
