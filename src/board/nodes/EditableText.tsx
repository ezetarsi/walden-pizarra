/**
 * Texto editable inline para nodos y etiquetas de aristas.
 *
 * - `EditableText`: muestra el texto y, cuando `editing` es true, un editor en el mismo lugar
 *   con la misma tipografía (no "salta" el layout).
 * - `InlineEditor`: el editor en sí (textarea que crece sola con la técnica del "espejo"
 *   en CSS grid → sirve tanto para nodos de ancho fijo como para textos de ancho automático).
 *
 * Teclado: Enter guarda (Shift+Enter = salto de línea si `multiline`), Esc cancela,
 * Tab (opcional) guarda y pasa al siguiente campo. Perder el foco guarda.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Ventana (ms) tras montar en la que un blur "robado" (menú que devuelve el foco) no cierra el editor. */
const FOCUS_GRACE_MS = 400
/** Ventana (ms) tras montar en la que las teclas que no llegan al editor se le redirigen. */
const REDIRECT_MS = 1500

function normalize(value: string, multiline: boolean): string {
  if (multiline) return value.replace(/\s+$/u, '').replace(/^(?:[ \t]*\n)+/u, '')
  return value.replace(/\s*\n\s*/gu, ' ').trim()
}

export type InlineEditorProps = {
  initial: string
  /** Se llama solo si el valor cambió (ya normalizado). */
  onSave: (value: string) => void
  /** Salir de edición (Enter, Esc, blur). */
  onExit: () => void
  /** Si existe, Tab guarda y llama a esto (sin llamar a onExit). */
  onTab?: () => void
  multiline?: boolean
  /** Si es false, dejar el texto vacío no guarda (vuelve al valor anterior). */
  allowEmpty?: boolean
  placeholder?: string
  ariaLabel: string
  /** Clase tipográfica (se aplica al contenedor; el textarea hereda la fuente). */
  className?: string
  /** Seleccionar todo al entrar (títulos) o poner el cursor al final (descripciones). */
  selectAll?: boolean
  maxLength?: number
}

export function InlineEditor({
  initial,
  onSave,
  onExit,
  onTab,
  multiline = false,
  allowEmpty = false,
  placeholder,
  ariaLabel,
  className,
  selectAll = true,
  maxLength,
}: InlineEditorProps) {
  const [draft, setDraft] = useState(initial)
  const ref = useRef<HTMLTextAreaElement>(null)
  const draftRef = useRef(initial)
  const finished = useRef(false)
  const touched = useRef(false)
  const mountedAt = useRef(0)
  const handlers = useRef({ onSave, onExit, onTab })
  useLayoutEffect(() => {
    handlers.current = { onSave, onExit, onTab }
  })

  const commit = (value: string) => {
    const next = normalize(value, multiline)
    if (!allowEmpty && next === '') return
    if (next !== initial) handlers.current.onSave(next)
  }

  const finish = (save: boolean, refocusNode = false) => {
    if (finished.current) return
    finished.current = true
    // Al salir con el teclado, el foco vuelve al nodo (para seguir navegando / borrar / Enter de nuevo).
    const host = refocusNode ? ref.current?.closest<HTMLElement>('.react-flow__node') : null
    if (save) commit(draftRef.current)
    handlers.current.onExit()
    if (host) requestAnimationFrame(() => host.focus({ preventScroll: true }))
  }

  // Foco + selección al entrar.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    mountedAt.current = performance.now()
    el.focus({ preventScroll: true })
    if (selectAll) el.select()
    else el.setSelectionRange(el.value.length, el.value.length)
  }, [selectAll])

  // Si el editor se desmonta sin terminar (otro cambió editingNodeId), guardamos igual.
  useEffect(() => {
    finished.current = false // StrictMode monta → desmonta → monta
    return () => {
      if (finished.current) return
      finished.current = true
      commit(draftRef.current)
    }
    // Solo al montar/desmontar: `commit` compara contra el valor con el que se entró a editar.
  }, [])

  // Teclas tipeadas justo después de entrar en edición pero antes de que el editor tenga el foco
  // (un menú o botón que todavía lo retiene): se redirigen al editor en vez de perderse o disparar
  // atajos del lienzo. Solo en la primera ventana tras montar y mientras no se tocó el editor.
  useEffect(() => {
    const onWindowKey = (e: globalThis.KeyboardEvent) => {
      const el = ref.current
      if (!el || finished.current || touched.current || document.activeElement === el) return
      if (performance.now() - mountedAt.current > REDIRECT_MS) return
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
      const t = e.target
      if (t instanceof HTMLElement && (t.isContentEditable || t.matches('input, textarea, select'))) return
      el.focus({ preventScroll: true })
      if (document.activeElement !== el) return
      e.preventDefault()
      e.stopPropagation()
      touched.current = true
      if (maxLength !== undefined && el.value.length - (el.selectionEnd - el.selectionStart) >= maxLength) return
      el.setRangeText(e.key, el.selectionStart, el.selectionEnd, 'end')
      draftRef.current = el.value
      setDraft(el.value)
    }
    window.addEventListener('keydown', onWindowKey, true)
    return () => window.removeEventListener('keydown', onWindowKey, true)
  }, [maxLength])

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // ⌘/Ctrl+K (paleta de comandos) funciona siempre, también escribiendo: la dejamos llegar al
    // atajo global (si no, el navegador usa su propio Ctrl+K y el editor queda a medio cerrar).
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') return
    // Que los atajos del lienzo (Supr, V, H, Ctrl+D…) no se enteren mientras se escribe.
    e.stopPropagation()
    touched.current = true
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && !(multiline && e.shiftKey)) {
      e.preventDefault()
      finish(true, true)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      finish(false, true)
    } else if (e.key === 'Tab' && handlers.current.onTab) {
      e.preventDefault()
      finished.current = true
      commit(draftRef.current)
      handlers.current.onTab()
    }
  }

  const onBlur = () => {
    if (finished.current) return
    // La ventana perdió el foco (alt+tab): seguimos editando.
    if (typeof document !== 'undefined' && !document.hasFocus()) return
    // Un menú/diálogo que se cierra puede devolverle el foco a su botón justo después de crear
    // el nodo: en ese caso recuperamos el foco en vez de cerrar la edición.
    if (!touched.current && performance.now() - mountedAt.current < FOCUS_GRACE_MS) {
      requestAnimationFrame(() => {
        if (!finished.current) ref.current?.focus({ preventScroll: true })
      })
      return
    }
    finish(true)
  }

  return (
    <div className={cn('wz-grow', className)} data-value={`${draft || placeholder || ''} `}>
      <textarea
        ref={ref}
        className="wz-grow__input nodrag nopan nowheel"
        rows={1}
        cols={1}
        value={draft}
        placeholder={placeholder}
        aria-label={ariaLabel}
        maxLength={maxLength}
        spellCheck
        onChange={(e) => {
          touched.current = true
          draftRef.current = e.target.value
          setDraft(e.target.value)
        }}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        onPointerDown={() => {
          touched.current = true
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      />
    </div>
  )
}

type DisplayTag = 'div' | 'p' | 'span'

export type EditableTextProps = {
  value: string
  editing: boolean
  /** Doble clic sobre el texto → entrar en edición. */
  onStartEdit?: () => void
  onSave: (value: string) => void
  onExit: () => void
  onTab?: () => void
  multiline?: boolean
  allowEmpty?: boolean
  placeholder?: string
  ariaLabel: string
  /** Clase tipográfica común (display y editor). */
  className?: string
  /** Clase extra solo para el modo lectura (ej. clamp de líneas). */
  displayClassName?: string
  /** Render custom del valor en modo lectura (viñetas, etc.). */
  render?: (value: string) => ReactNode
  selectAll?: boolean
  maxLength?: number
  as?: DisplayTag
  title?: string
}

export function EditableText({
  value,
  editing,
  onStartEdit,
  onSave,
  onExit,
  onTab,
  multiline,
  allowEmpty,
  placeholder,
  ariaLabel,
  className,
  displayClassName,
  render,
  selectAll,
  maxLength,
  as: Tag = 'div',
  title,
}: EditableTextProps) {
  if (editing) {
    return (
      <InlineEditor
        initial={value}
        onSave={onSave}
        onExit={onExit}
        onTab={onTab}
        multiline={multiline}
        allowEmpty={allowEmpty}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        className={className}
        selectAll={selectAll}
        maxLength={maxLength}
      />
    )
  }
  return (
    <Tag
      className={cn('wz-et', className, displayClassName, !value && 'is-empty')}
      title={title}
      onDoubleClick={
        onStartEdit
          ? (e) => {
              e.stopPropagation()
              onStartEdit()
            }
          : undefined
      }
    >
      {value ? (render ? render(value) : value) : placeholder ? <span className="wz-et__ph">{placeholder}</span> : null}
    </Tag>
  )
}
