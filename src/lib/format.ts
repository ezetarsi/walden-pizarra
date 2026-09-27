const rtf = new Intl.RelativeTimeFormat('es-AR', { numeric: 'auto' })
const dtf = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const df = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })

/** "recién", "hace 5 minutos", "ayer", "hace 3 días", o la fecha si es más viejo. */
export function timeAgo(ts: number, now = Date.now()): string {
  const diff = Math.round((ts - now) / 1000)
  const abs = Math.abs(diff)
  if (abs < 45) return 'recién'
  if (abs < 60 * 60) return rtf.format(Math.round(diff / 60), 'minute')
  if (abs < 60 * 60 * 24) return rtf.format(Math.round(diff / 3600), 'hour')
  if (abs < 60 * 60 * 24 * 7) return rtf.format(Math.round(diff / 86400), 'day')
  return df.format(ts)
}

/** "22 sept, 14:05" */
export function formatDateTime(ts: number): string {
  return dtf.format(ts)
}

/** plural(3, 'nodo', 'nodos') → "3 nodos". */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}
