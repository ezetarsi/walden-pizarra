import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { Plus, X } from 'lucide-react'
import { normalize } from './iconKeywords'
import { MAX_TAG, mergeTags } from './utils'

/**
 * Chips editables: Enter o coma agregan, Backspace con el campo vacío borra la
 * última, pegar "a, b, c" agrega varias. Sugiere etiquetas que ya existen en la pizarra.
 */
export function TagInput({
  value,
  onChange,
  placeholder = 'Agregá y apretá Enter',
  ariaLabel,
  color,
  getSuggestions,
}: {
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  ariaLabel: string
  /** Hex del color de los chips. */
  color: string
  /** Etiquetas existentes en la pizarra (se consulta al enfocar). */
  getSuggestions?: () => string[]
}) {
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  const [pool, setPool] = useState<string[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  // Último valor conocido: evita pisar un agregado anterior si todavía no volvió el eco del Y.Doc.
  const latest = useRef(value)
  useLayoutEffect(() => {
    latest.current = value
  }, [value])

  const commit = (next: string[]) => {
    latest.current = next
    onChange(next)
  }
  const add = (items: string[]) => {
    const cur = latest.current
    const next = mergeTags(cur, items)
    if (next.length !== cur.length) commit(next)
  }
  const removeAt = (i: number) => commit(latest.current.filter((_, j) => j !== i))

  const suggestions = useMemo(() => {
    if (!focused || !pool.length) return []
    const have = new Set(value.map(normalize))
    const q = normalize(text)
    return pool.filter((t) => !have.has(normalize(t)) && (!q || normalize(t).includes(q))).slice(0, 6)
  }, [focused, pool, value, text])

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      if (text.trim()) {
        add([text])
        setText('')
      }
    } else if (e.key === 'Backspace' && !text && latest.current.length) {
      e.preventDefault()
      removeAt(latest.current.length - 1)
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      setText('')
      e.currentTarget.blur()
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text')
    if (!/[,\n;]/.test(pasted)) return
    e.preventDefault()
    add(pasted.split(/[,\n;]/))
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        className="wi-tagbox"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            e.preventDefault()
            inputRef.current?.focus()
          }
        }}
      >
        {value.map((t, i) => (
          <span key={`${t}-${i}`} className="wi-chip" style={{ '--c': color } as CSSProperties}>
            <span className="truncate">{t}</span>
            <button type="button" className="wi-chip-x" aria-label={`Quitar «${t}»`} onClick={() => removeAt(i)}>
              <X size={12} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => {
            const v = e.target.value
            if (v.includes(',')) {
              const parts = v.split(',')
              const last = parts.pop() ?? ''
              add(parts)
              setText(last)
            } else setText(v)
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onFocus={() => {
            setFocused(true)
            if (getSuggestions) setPool(getSuggestions())
          }}
          onBlur={() => {
            setFocused(false)
            if (text.trim()) {
              add([text])
              setText('')
            }
          }}
          placeholder={value.length ? '' : placeholder}
          aria-label={ariaLabel}
          aria-describedby={suggestions.length ? listId : undefined}
          maxLength={MAX_TAG}
          className="h-6 min-w-[90px] flex-1 bg-transparent px-1 text-[13px] text-fg outline-none placeholder:text-subtle focus-visible:outline-none"
        />
      </div>
      {suggestions.length ? (
        <div id={listId} className="flex flex-wrap items-center gap-1.5" aria-label="Sugerencias">
          <span className="text-[11px] text-subtle">Sugeridas:</span>
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              className="wi-suggest"
              // Evita que el input pierda el foco antes del clic.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                add([s])
                setText('')
              }}
            >
              <Plus size={11} aria-hidden="true" />
              {s}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
