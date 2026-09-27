/**
 * Tests de las plantillas: contrato público, validez de los datos y diagramación
 * (sin superposiciones, zonas que contienen a sus nodos con margen, zonas separadas).
 */
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { DEFAULT_NODE_SIZE } from './defaults'
import { getTemplate, templateMetas, TEMPLATES, type TemplateDef } from './templates'
import {
  ACCENTS,
  EDGE_KINDS,
  EDGE_PATHS,
  HANDLE_IDS,
  ICON_KEYS,
  NODE_KINDS,
  NOTE_VARIANTS,
  PRIORITIES,
  SYSTEM_STATUSES,
  TEMPLATE_IDS,
  TEXT_SIZES,
  type BoardContent,
  type StoredNode,
  type TemplateId,
  type TextSize,
} from './types'
import { computePreview, readContent, replaceContent } from './yboard'

// ───────────────────────────── Geometría ─────────────────────────────

type Rect = { x: number; y: number; w: number; h: number }

/**
 * Lugar mínimo que ocupa cada tipo de nodo en el lienzo (más que DEFAULT_NODE_SIZE:
 * chips, viñetas y títulos largos agrandan los nodos). Se define acá, independiente
 * de templates.ts, para que el test verifique la diagramación de verdad.
 */
const RESERVED = {
  system: { w: 280, h: 220 },
  note: { w: 240, h: 170 },
  module: { w: 240, h: 90 },
  actor: { w: 170, h: 150 },
} as const

/** Alto de una línea de texto libre según su tamaño (con aire). */
const TEXT_LINE_H: Record<TextSize, number> = { sm: 32, md: 40, lg: 56, xl: 80 }

/** Margen mínimo entre el borde de una zona y sus nodos. */
const ZONE_MIN_PAD = 48
/** Banda del encabezado de la zona (título + número de orden). */
const ZONE_HEADER = 64
/** Separación mínima entre zonas. */
const ZONE_MIN_GAP = 80
/** Aire mínimo entre dos nodos (además del lugar reservado). */
const NODE_MIN_GAP = 16

function footprint(n: StoredNode): Rect {
  const { x, y } = n.position
  const d = n.data
  switch (d.kind) {
    case 'zone':
      return { x, y, w: n.width ?? 0, h: n.height ?? 0 }
    case 'text':
      return { x, y, w: n.width ?? DEFAULT_NODE_SIZE.text.w, h: TEXT_LINE_H[d.size] }
    default: {
      const r = RESERVED[d.kind]
      return { x, y, w: Math.max(r.w, n.width ?? 0), h: r.h }
    }
  }
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/** ¿`inner` entra en la zona respetando el encabezado y los márgenes? */
function insideZone(inner: Rect, zone: Rect): boolean {
  return (
    inner.x >= zone.x + ZONE_MIN_PAD &&
    inner.x + inner.w <= zone.x + zone.w - ZONE_MIN_PAD &&
    inner.y >= zone.y + ZONE_HEADER + ZONE_MIN_PAD &&
    inner.y + inner.h <= zone.y + zone.h - ZONE_MIN_PAD
  )
}

/** Separación entre dos rectángulos (0 si se tocan o se superponen). */
function separation(a: Rect, b: Rect): number {
  const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0)
  const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0)
  return Math.max(dx, dy)
}

// ───────────────────────────── Helpers de contenido ─────────────────────────────

const zonesOf = (c: BoardContent) => c.nodes.filter((n) => n.data.kind === 'zone')
const nonZones = (c: BoardContent) => c.nodes.filter((n) => n.data.kind !== 'zone')
const titled = (c: BoardContent, title: string) => c.nodes.filter((n) => n.data.title === title)

/** Zona que contiene al nodo (con márgenes), o undefined. */
function zoneOf(c: BoardContent, n: StoredNode): StoredNode | undefined {
  return zonesOf(c).find((z) => insideZone(footprint(n), footprint(z)))
}

function nodeByTitleIn(c: BoardContent, title: string, zoneTitle: string): StoredNode {
  const matches = titled(c, title).filter((n) => zoneOf(c, n)?.data.title === zoneTitle)
  expect(matches, `"${title}" en la zona "${zoneTitle}"`).toHaveLength(1)
  return matches[0]
}

const includes = <T extends string>(list: readonly T[], v: unknown): boolean =>
  typeof v === 'string' && (list as readonly string[]).includes(v)

function mustGet(id: TemplateId): TemplateDef {
  const t = getTemplate(id)
  if (!t) throw new Error(`Falta la plantilla ${id}`)
  return t
}

// ───────────────────────────── Registro ─────────────────────────────

describe('registro de plantillas', () => {
  it('expone las 4 plantillas en el orden acordado', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(['blank', 'ecosistema', 'roadmap', 'brainstorm'])
    expect([...TEMPLATE_IDS].sort()).toEqual(TEMPLATES.map((t) => t.id).sort())
  })

  it('getTemplate devuelve cada plantilla por id y undefined si no existe', () => {
    for (const id of TEMPLATE_IDS) expect(getTemplate(id)?.id).toBe(id)
    expect(getTemplate('no-existe' as TemplateId)).toBeUndefined()
  })

  it('templateMetas devuelve solo metadatos, en el mismo orden', () => {
    const metas = templateMetas()
    expect(metas.map((m) => m.id)).toEqual(TEMPLATES.map((t) => t.id))
    for (const m of metas) {
      expect(Object.keys(m).sort()).toEqual(['description', 'emoji', 'id', 'name'])
      expect(m.name.trim()).not.toBe('')
      expect(m.emoji.trim()).not.toBe('')
      expect(m.description.trim()).not.toBe('')
      expect(m.description.length).toBeLessThanOrEqual(280)
    }
    expect(metas.find((m) => m.id === 'ecosistema')).toMatchObject({ name: 'Ecosistema Walden', emoji: '🌐' })
    expect(metas.find((m) => m.id === 'roadmap')).toMatchObject({ name: 'Roadmap del proyecto', emoji: '🗺️' })
    expect(metas.find((m) => m.id === 'brainstorm')).toMatchObject({ name: 'Ideas y preguntas', emoji: '💡' })
  })

  it('"En blanco" arma un lienzo vacío', () => {
    expect(mustGet('blank').build()).toEqual({ nodes: [], edges: [] })
  })
})

// ───────────────────────────── Validez y diagramación (todas) ─────────────────────────────

describe.each(TEMPLATES.filter((t) => t.id !== 'blank').map((t) => [t.id, t] as const))('plantilla %s', (_id, tpl) => {
  const content = tpl.build()

  it('build() genera ids nuevos (y únicos) en cada llamada', () => {
    const again = tpl.build()
    const ids = (c: BoardContent) => [...c.nodes.map((n) => n.id), ...c.edges.map((e) => e.id)]
    const a = ids(content)
    const b = new Set(ids(again))
    expect(new Set(a).size).toBe(a.length)
    expect(b.size).toBe(a.length)
    expect(a.filter((id) => b.has(id))).toEqual([])
    // Misma forma: solo cambian los ids y las fechas.
    expect(again.nodes.map((n) => [n.type, n.data.title, n.position])).toEqual(
      content.nodes.map((n) => [n.type, n.data.title, n.position]),
    )
  })

  it('los nodos tienen tipos y datos válidos', () => {
    expect(content.nodes.length).toBeGreaterThan(0)
    for (const n of content.nodes) {
      const d = n.data
      const where = `${n.type} "${d.title}"`
      expect(includes(NODE_KINDS, n.type), where).toBe(true)
      expect(n.type, where).toBe(d.kind)
      expect(d.title.trim(), where).not.toBe('')
      expect(d.title, where).toBe(d.title.trim())
      expect(Number.isInteger(n.position.x) && Number.isInteger(n.position.y), where).toBe(true)
      if (d.accent !== undefined) expect(includes(ACCENTS, d.accent), where).toBe(true)
      if (d.priority !== undefined) expect(includes(PRIORITIES, d.priority), where).toBe(true)
      if (d.tags !== undefined) expect(d.tags.every((t) => t.trim() !== ''), where).toBe(true)
      if (d.description !== undefined) expect(d.description.trim(), where).not.toBe('')
      if (d.link !== undefined) expect(d.link, where).toMatch(/^https:\/\//)
      if (n.width !== undefined) expect(n.width, where).toBeGreaterThan(0)
      switch (d.kind) {
        case 'system':
          expect(includes(SYSTEM_STATUSES, d.status), where).toBe(true)
          if (d.icon !== undefined) expect(includes(ICON_KEYS, d.icon), where).toBe(true)
          for (const cap of d.capabilities ?? []) expect(cap.trim(), where).not.toBe('')
          break
        case 'note':
          expect(includes(NOTE_VARIANTS, d.variant), where).toBe(true)
          break
        case 'module':
          if (d.icon !== undefined) expect(includes(ICON_KEYS, d.icon), where).toBe(true)
          if (d.progress !== undefined) expect(d.progress >= 0 && d.progress <= 100, where).toBe(true)
          break
        case 'text':
          expect(includes(TEXT_SIZES, d.size), where).toBe(true)
          break
        case 'zone':
          expect(n.width, where).toBeGreaterThan(0)
          expect(n.height, where).toBeGreaterThan(0)
          expect(Number.isInteger(d.order), where).toBe(true)
          break
        case 'actor':
          break
      }
    }
  })

  it('las conexiones apuntan a nodos existentes y son válidas', () => {
    const ids = new Set(content.nodes.map((n) => n.id))
    const seen = new Set<string>()
    for (const e of content.edges) {
      const where = `${e.source} → ${e.target}`
      expect(ids.has(e.source), where).toBe(true)
      expect(ids.has(e.target), where).toBe(true)
      expect(e.source, where).not.toBe(e.target)
      for (const h of [e.sourceHandle, e.targetHandle]) {
        if (h !== null && h !== undefined) expect(includes(HANDLE_IDS, h), where).toBe(true)
      }
      expect(includes(EDGE_KINDS, e.data.kind), where).toBe(true)
      if (e.data.path !== undefined) expect(includes(EDGE_PATHS, e.data.path), where).toBe(true)
      if (e.data.accent !== undefined) expect(includes(ACCENTS, e.data.accent), where).toBe(true)
      if (e.data.label !== undefined) expect(e.data.label.trim(), where).not.toBe('')
      const key = `${e.source}|${e.target}|${e.data.kind}`
      expect(seen.has(key), `conexión duplicada ${where}`).toBe(false)
      seen.add(key)
      // Las zonas y los textos no tienen handles.
      for (const id of [e.source, e.target]) {
        const n = content.nodes.find((x) => x.id === id)
        expect(n?.type === 'zone' || n?.type === 'text', where).toBe(false)
      }
    }
  })

  it(`ningún nodo se superpone con otro (y quedan al menos ${NODE_MIN_GAP} px de aire)`, () => {
    const list = nonZones(content)
    const tooClose: string[] = []
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = footprint(list[i])
        const b = footprint(list[j])
        if (intersects(a, b) || separation(a, b) < NODE_MIN_GAP) {
          tooClose.push(`"${list[i].data.title}" / "${list[j].data.title}"`)
        }
      }
    }
    expect(tooClose).toEqual([])
  })

  it('las zonas no se superponen y dejan aire entre sí', () => {
    const zones = zonesOf(content)
    expect(zones.length).toBeGreaterThan(0)
    for (let i = 0; i < zones.length; i++) {
      for (let j = i + 1; j < zones.length; j++) {
        const gap = separation(footprint(zones[i]), footprint(zones[j]))
        expect(gap, `"${zones[i].data.title}" / "${zones[j].data.title}"`).toBeGreaterThanOrEqual(ZONE_MIN_GAP)
      }
    }
  })

  it('cada nodo queda dentro de exactamente una zona (los textos pueden quedar afuera)', () => {
    const zones = zonesOf(content)
    for (const n of nonZones(content)) {
      const r = footprint(n)
      const containing = zones.filter((z) => insideZone(r, footprint(z)))
      const touching = zones.filter((z) => intersects(r, footprint(z)))
      const where = `${n.type} "${n.data.title}"`
      if (n.type === 'text') {
        // Un texto está adentro de una zona (con margen) o completamente afuera de todas.
        expect(containing.length === 1 || touching.length === 0, where).toBe(true)
        expect(containing.length, where).toBeLessThanOrEqual(1)
      } else {
        expect(containing.length, where).toBe(1)
        expect(touching.length, where).toBe(1)
      }
    }
  })

  it('las zonas tienen un orden de presentación 1..n sin repetir', () => {
    const orders = zonesOf(content).map((z) => (z.data.kind === 'zone' ? z.data.order : undefined))
    expect([...orders].sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual(orders.map((_, i) => i + 1))
  })

  it('se carga en un Y.Doc sin perder nada', () => {
    const doc = new Y.Doc()
    replaceContent(doc, content, 'test')
    const back = readContent(doc)
    expect(back.nodes).toHaveLength(content.nodes.length)
    expect(back.edges).toHaveLength(content.edges.length)
    expect(computePreview(back)).toHaveLength(content.nodes.length)
    const original = new Map(content.nodes.map((n) => [n.id, n]))
    for (const n of back.nodes) {
      expect(n.position).toEqual(original.get(n.id)?.position)
      expect(n.data.title).toBe(original.get(n.id)?.data.title)
    }
  })
})

// ───────────────────────────── Contenido específico ─────────────────────────────

describe('Ecosistema Walden', () => {
  const c = mustGet('ecosistema').build()
  const HOY = 'Hoy · Cómo funciona la operación'
  const MAN = 'Mañana · Ecosistema Walden'

  it('tiene título y las 4 zonas en orden', () => {
    const title = titled(c, 'Ecosistema Walden — de hoy a mañana')[0]
    expect(title?.data).toMatchObject({ kind: 'text', size: 'xl' })
    const zones = zonesOf(c)
      .map((z) => (z.data.kind === 'zone' ? [z.data.order, z.data.title] : []))
      .sort((a, b) => Number(a[0]) - Number(b[0]))
    expect(zones).toEqual([
      [1, HOY],
      [2, MAN],
      [3, 'Cómo sincronizar mejor'],
      [4, 'Preguntas abiertas'],
    ])
  })

  it('Hoy: ECOMAP a reemplazar, sincronizado con Mercado Libre y Tienda Nube', () => {
    const ecomap = nodeByTitleIn(c, 'ECOMAP', HOY)
    const ml = nodeByTitleIn(c, 'Mercado Libre', HOY)
    const tn = nodeByTitleIn(c, 'Tienda Nube', HOY)
    expect(ecomap.data).toMatchObject({ kind: 'system', status: 'reemplazar' })
    expect(ml.data).toMatchObject({ kind: 'system', status: 'externo', accent: 'yellow', icon: 'Handshake' })
    expect(tn.data).toMatchObject({ kind: 'system', status: 'externo', icon: 'Store' })
    for (const target of [ml, tn]) {
      const e = c.edges.find((x) => x.source === ecomap.id && x.target === target.id)
      expect(e?.data.kind).toBe('sync')
      expect(e?.data.label).toBeTruthy()
    }
  })

  it('Hoy: Brian y Valentin vinculados a sus usuarios reales', () => {
    const brian = nodeByTitleIn(c, 'Brian', HOY)
    const valentin = nodeByTitleIn(c, 'Valentin', HOY)
    expect(brian.data).toMatchObject({ kind: 'actor', userId: 'brian', role: 'Director de Operaciones' })
    expect(valentin.data).toMatchObject({ kind: 'actor', userId: 'valentin', role: 'Operación Walden' })
  })

  it('Mañana: ERP en el centro, conectado con WMS, catálogo, hub, canales y ARCA', () => {
    const erp = nodeByTitleIn(c, 'Walden ERP', MAN)
    const wms = nodeByTitleIn(c, 'WMS', MAN)
    const catalogo = nodeByTitleIn(c, 'Catálogo Mayorista', MAN)
    const hub = nodeByTitleIn(c, 'Hub de integraciones', MAN)
    const ml = nodeByTitleIn(c, 'Mercado Libre', MAN)
    const tn = nodeByTitleIn(c, 'Tienda Nube', MAN)
    const arca = nodeByTitleIn(c, 'ARCA', MAN)
    for (const n of [erp, wms, catalogo, hub]) expect(n.data).toMatchObject({ kind: 'system', status: 'nuevo' })
    for (const n of [ml, tn, arca]) expect(n.data).toMatchObject({ kind: 'system', status: 'externo' })
    const kindOf = (s: StoredNode, t: StoredNode) => c.edges.find((e) => e.source === s.id && e.target === t.id)?.data.kind
    expect(kindOf(catalogo, erp)).toBe('datos')
    expect(kindOf(erp, wms)).toBe('sync')
    expect(kindOf(erp, hub)).toBe('sync')
    expect(kindOf(hub, ml)).toBe('sync')
    expect(kindOf(hub, tn)).toBe('sync')
    expect(kindOf(erp, arca)).toBe('datos')
  })

  it('el ERP "reemplaza" a ECOMAP, cruzando de Mañana a Hoy', () => {
    const erp = nodeByTitleIn(c, 'Walden ERP', MAN)
    const ecomap = nodeByTitleIn(c, 'ECOMAP', HOY)
    const e = c.edges.find((x) => x.source === erp.id && x.target === ecomap.id)
    expect(e?.data).toMatchObject({ kind: 'reemplaza', label: 'reemplaza' })
  })

  it('las preguntas abiertas son 6 a 8 notas de tipo pregunta', () => {
    const inZone = nonZones(c).filter((n) => zoneOf(c, n)?.data.title === 'Preguntas abiertas')
    expect(inZone.length).toBeGreaterThanOrEqual(6)
    expect(inZone.length).toBeLessThanOrEqual(8)
    for (const n of inZone) expect(n.data).toMatchObject({ kind: 'note', variant: 'pregunta' })
  })

  it('"Cómo sincronizar mejor" tiene ideas y decisiones', () => {
    const inZone = nonZones(c).filter((n) => zoneOf(c, n)?.data.title === 'Cómo sincronizar mejor')
    const variants = new Set(inZone.map((n) => (n.data.kind === 'note' ? n.data.variant : n.data.kind)))
    expect(variants.has('idea')).toBe(true)
    expect(variants.has('decision')).toBe(true)
    expect(inZone.length).toBeGreaterThanOrEqual(6)
  })
})

describe('Roadmap del proyecto', () => {
  const c = mustGet('roadmap').build()

  it('tiene 5 fases de izquierda a derecha', () => {
    const zones = zonesOf(c).sort((a, b) => a.position.x - b.position.x)
    expect(zones.map((z) => (z.data.kind === 'zone' ? z.data.order : 0))).toEqual([1, 2, 3, 4, 5])
    expect(zones.map((z) => z.data.title)).toEqual([
      'Fase 0 · Descubrimiento',
      'Fase 1 · ERP núcleo + integraciones (adiós ECOMAP)',
      'Fase 2 · WMS',
      'Fase 3 · Catálogo Mayorista',
      'Fase 4 · Mejora continua',
    ])
    for (const z of zones) {
      const modules = nonZones(c).filter((n) => n.type === 'module' && zoneOf(c, n)?.id === z.id)
      expect(modules.length, z.data.title).toBeGreaterThanOrEqual(3)
    }
  })

  it('los módulos arrancan en 0 % de avance', () => {
    const modules = c.nodes.filter((n) => n.data.kind === 'module')
    expect(modules.length).toBeGreaterThan(0)
    for (const m of modules) expect(m.data).toMatchObject({ kind: 'module', progress: 0 })
  })

  it('hay dependencias entre módulos de fases distintas', () => {
    const cross = c.edges.filter((e) => {
      if (e.data.kind !== 'depende') return false
      const s = c.nodes.find((n) => n.id === e.source)
      const t = c.nodes.find((n) => n.id === e.target)
      return !!s && !!t && zoneOf(c, s)?.id !== zoneOf(c, t)?.id
    })
    expect(cross.length).toBeGreaterThanOrEqual(4)
  })

  it('incluye la decisión de arrancar por el núcleo, planteada como propuesta', () => {
    const d = c.nodes.find((n) => n.data.kind === 'note' && n.data.variant === 'decision')
    expect(d?.data.description).toMatch(/^Propuesta/)
  })
})

describe('Ideas y preguntas', () => {
  const c = mustGet('brainstorm').build()

  it('tiene 4 zonas en una grilla de 2×2', () => {
    const zones = zonesOf(c)
    expect(zones.map((z) => z.data.title).sort()).toEqual(['Decisiones', 'Dolores actuales', 'Ideas', 'Preguntas'])
    expect(new Set(zones.map((z) => z.position.x)).size).toBe(2)
    expect(new Set(zones.map((z) => z.position.y)).size).toBe(2)
  })

  it('cada zona arranca con 2 o 3 notas y una consigna', () => {
    for (const z of zonesOf(c)) {
      const inside = nonZones(c).filter((n) => zoneOf(c, n)?.id === z.id)
      const notes = inside.filter((n) => n.type === 'note')
      expect(notes.length, z.data.title).toBeGreaterThanOrEqual(2)
      expect(notes.length, z.data.title).toBeLessThanOrEqual(3)
      expect(inside.filter((n) => n.type === 'text'), z.data.title).toHaveLength(1)
    }
  })

  it('explica cómo agregar notas', () => {
    expect(c.nodes.some((n) => n.data.kind === 'text' && n.data.title.startsWith('Doble clic'))).toBe(true)
  })
})
