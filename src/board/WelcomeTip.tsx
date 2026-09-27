/**
 * Tip de bienvenida (primera visita a una pizarra en este navegador). Descartable.
 * Se cierra solo si empezás a seguir a alguien o a presentar (taparía la vista).
 */
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Sparkles, X } from 'lucide-react'
import { Button, IconButton, Kbd } from '@/ui'
import { useCanvasUi } from './canvasUi'
import { lsGet, lsSet, MOD } from './utils'

const KEY = 'walden:board:welcome:v1'

export function WelcomeTip({ name }: { name: string }) {
  const { following, presenting } = useCanvasUi()
  const [open, setOpen] = useState(() => lsGet(KEY) !== '1')
  const dismiss = () => {
    setOpen(false)
    lsSet(KEY, '1')
  }
  const busy = following != null || presenting != null
  useEffect(() => {
    if (busy) setOpen(false)
  }, [busy])
  return (
    <AnimatePresence>
      {open ? (
        <motion.aside
          role="dialog"
          aria-label="Bienvenida"
          className="wz-welcome glass"
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          // La salida no hereda la demora de la entrada: al tocar "¡Entendido!" se va enseguida.
          exit={{ opacity: 0, y: 12, scale: 0.98, transition: { duration: 0.16, ease: 'easeIn' } }}
          transition={{ duration: 0.3, delay: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <div className="flex items-start gap-3">
            <div className="wz-welcome-icon" aria-hidden="true">
              <Sparkles size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold tracking-tight text-fg">¡Hola, {name}! 👋</h2>
              <p className="mt-0.5 text-[13px] leading-relaxed text-muted">Todo lo que hagas acá se ve en vivo y se guarda solo.</p>
            </div>
            <IconButton icon={X} label="Cerrar" size="xs" onClick={dismiss} />
          </div>
          <ul className="mt-3 flex flex-col gap-2 text-[13px] text-fg">
            <li className="flex items-center gap-2">
              <span className="wz-welcome-bullet">1</span>
              <span>
                <strong>Doble clic</strong> en el lienzo para anotar una idea.
              </span>
            </li>
            <li className="flex items-center gap-2">
              <span className="wz-welcome-bullet">2</span>
              <span>
                Arrastrá desde los <strong>puntitos</strong> de un elemento para conectarlo.
              </span>
            </li>
            <li className="flex items-center gap-2">
              <span className="wz-welcome-bullet">3</span>
              <span className="flex flex-wrap items-center gap-1">
                <Kbd>{MOD}K</Kbd> para buscar y <Kbd>?</Kbd> para ver atajos.
              </span>
            </li>
          </ul>
          <div className="mt-4 flex justify-end">
            <Button size="sm" variant="primary" onClick={dismiss}>
              ¡Entendido!
            </Button>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  )
}
