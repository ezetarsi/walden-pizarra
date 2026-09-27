/**
 * Plantillas de pizarra.
 *
 * Contrato público (no cambia):
 *   - TEMPLATES: TemplateDef[]  (orden: blank, ecosistema, roadmap, brainstorm)
 *   - getTemplate(id): TemplateDef | undefined
 *   - templateMetas(): TemplateMeta[]
 *
 * Cada build() arma contenido NUEVO (ids nuevos en cada llamada) con makeNode/makeEdge.
 *
 * Contenido: no inventamos hechos sobre Walden. Lo que no sabemos va como nota
 * "pregunta" o como propuesta/hipótesis marcada "a validar". Los datos técnicos
 * (APIs de Mercado Libre y Tienda Nube, ARCA, WMS, venta mayorista) salen de la
 * documentación oficial relevada para el proyecto.
 *
 * Diagramación: todo se ubica con grillas dentro de cada zona. Las celdas tienen
 * lugar de sobra para que los nodos crezcan con su contenido (chips, viñetas) y
 * para que entren las etiquetas de las conexiones. Las zonas contienen a sus
 * nodos con margen y no se tocan entre sí (lo verifica templates.test.ts).
 */
import { DEFAULT_NODE_SIZE, makeEdge, makeNode } from './defaults'
import type {
  Accent,
  ActorData,
  BoardContent,
  EdgeKind,
  EdgePath,
  HandleId,
  IconKey,
  ModuleData,
  NodeDataBase,
  NoteVariant,
  StoredEdge,
  StoredNode,
  SystemData,
  TemplateId,
  TemplateMeta,
  TextSize,
  XY,
} from './types'

export type TemplateDef = TemplateMeta & {
  /** Construye contenido nuevo (ids nuevos en cada llamada). */
  build: () => BoardContent
}

// ───────────────────────────── Geometría ─────────────────────────────

type Size = { w: number; h: number }
type Rect = { x: number; y: number; w: number; h: number }
type VAlign = 'top' | 'middle'

function atLeast(base: Size, w: number, h: number): Size {
  return { w: Math.max(base.w, w), h: Math.max(base.h, h) }
}

/**
 * Lugar reservado por tipo de nodo. Es más que DEFAULT_NODE_SIZE porque los nodos
 * crecen con su contenido (chips de capacidades, viñetas, títulos de dos líneas).
 */
const RESERVED = {
  system: atLeast(DEFAULT_NODE_SIZE.system, 280, 220),
  note: atLeast(DEFAULT_NODE_SIZE.note, 240, 170),
  module: atLeast(DEFAULT_NODE_SIZE.module, 240, 90),
  actor: atLeast(DEFAULT_NODE_SIZE.actor, 170, 150),
} as const

/** Margen interno de las zonas. Arriba va la banda del encabezado (~64 px) + aire. */
const ZONE_PAD_X = 56
const ZONE_PAD_TOP = 120
const ZONE_PAD_BOTTOM = 56
/** Separación entre zonas vecinas. */
const ZONE_GAP = 120
/** Encabezado de cada plantilla: título (xl), subtítulo (md) y ayuda (sm). */
const HEADER_Y = { title: 0, subtitle: 96, hint: 152 } as const
/** Altura donde arrancan las zonas (debajo del encabezado). */
const ZONES_TOP = 240

type GridSpec = {
  /** Ancho de cada columna. */
  cols: number[]
  /** Alto de cada fila. */
  rows: number[]
  /** Separación entre columnas (un valor para todas o uno por hueco). */
  gapX: number | number[]
  /** Separación entre filas (un valor para todas o uno por hueco). */
  gapY: number | number[]
}

type ZoneGrid = {
  /** Rectángulo de la zona (grilla + márgenes + encabezado). */
  zone: Rect
  cell: (col: number, row: number) => Rect
  /** Rectángulo que va desde la celda (c0, r0) hasta la (c1, r1) inclusive. */
  span: (c0: number, r0: number, c1: number, r1: number) => Rect
}

function starts(from: number, sizes: number[], gap: number | number[]): number[] {
  const out: number[] = []
  let acc = from
  sizes.forEach((size, i) => {
    out.push(acc)
    acc += size + (typeof gap === 'number' ? gap : (gap[i] ?? 0))
  })
  return out
}

/** Zona con una grilla adentro. `origin` es la esquina superior izquierda de la zona. */
function zoneGrid(origin: XY, spec: GridSpec): ZoneGrid {
  const xs = starts(origin.x + ZONE_PAD_X, spec.cols, spec.gapX)
  const ys = starts(origin.y + ZONE_PAD_TOP, spec.rows, spec.gapY)
  const lastC = spec.cols.length - 1
  const lastR = spec.rows.length - 1
  const contentW = xs[lastC] + spec.cols[lastC] - xs[0]
  const contentH = ys[lastR] + spec.rows[lastR] - ys[0]
  const zone: Rect = {
    x: origin.x,
    y: origin.y,
    w: contentW + 2 * ZONE_PAD_X,
    h: contentH + ZONE_PAD_TOP + ZONE_PAD_BOTTOM,
  }
  const cell = (col: number, row: number): Rect => {
    if (col < 0 || col > lastC || row < 0 || row > lastR) {
      throw new Error(`Celda fuera de la grilla: (${col}, ${row})`)
    }
    return { x: xs[col], y: ys[row], w: spec.cols[col], h: spec.rows[row] }
  }
  const span = (c0: number, r0: number, c1: number, r1: number): Rect => {
    const a = cell(c0, r0)
    const b = cell(c1, r1)
    return { x: a.x, y: a.y, w: b.x + b.w - a.x, h: b.y + b.h - a.y }
  }
  return { zone, cell, span }
}

/** Centra horizontalmente un nodo de tamaño `size` en la celda (arriba o al medio en vertical). */
function place(cell: Rect, size: Size, valign: VAlign): XY {
  return {
    x: cell.x + (cell.w - size.w) / 2,
    y: valign === 'top' ? cell.y : cell.y + (cell.h - size.h) / 2,
  }
}

function rightOf(r: Rect): number {
  return r.x + r.w
}

function bottomOf(r: Rect): number {
  return r.y + r.h
}

// ───────────────────────────── Constructor ─────────────────────────────

/** Quita las claves undefined (los datos guardados quedan prolijos). */
function compact<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v
  return out as T
}

type Extras = Pick<NodeDataBase, 'description' | 'accent' | 'tags' | 'priority' | 'owner' | 'link'>
type SystemInput = Extras & Pick<SystemData, 'title' | 'status' | 'icon'> & Pick<SystemData, 'capabilities'>
type NoteInput = Extras & { title: string; width?: number }
type ModuleInput = Extras & Pick<ModuleData, 'title' | 'icon' | 'progress'> & { width?: number }
type ActorInput = Extras & Pick<ActorData, 'title' | 'role' | 'userId'>
type ZoneInput = { title: string; order: number; accent: Accent; description?: string }
type LinkOptions = {
  label?: string
  /** Handle de origen (t, r, b, l). */
  from?: HandleId
  /** Handle de destino (t, r, b, l). */
  to?: HandleId
  accent?: Accent
  path?: EdgePath
  note?: string
}

class BoardBuilder {
  private readonly nodes: StoredNode[] = []
  private readonly edges: StoredEdge[] = []
  private readonly now = Date.now()

  private add(node: StoredNode): string {
    this.nodes.push(node)
    return node.id
  }

  zone(rect: Rect, input: ZoneInput): string {
    return this.add(
      makeNode('zone', { x: rect.x, y: rect.y }, { width: rect.w, height: rect.h, now: this.now, data: compact(input) }),
    )
  }

  text(pos: XY, width: number, title: string, size: TextSize): string {
    return this.add(makeNode('text', pos, { width, now: this.now, data: { title, size } }))
  }

  /** Título grande, subtítulo y una línea de ayuda arriba a la izquierda, fuera de las zonas. */
  header(title: string, subtitle: string, hint: string): void {
    this.text({ x: 0, y: HEADER_Y.title }, 1600, title, 'xl')
    this.text({ x: 0, y: HEADER_Y.subtitle }, 1800, subtitle, 'md')
    this.text({ x: 0, y: HEADER_Y.hint }, 2000, hint, 'sm')
  }

  system(cell: Rect, input: SystemInput, valign: VAlign = 'top'): string {
    return this.add(makeNode('system', place(cell, RESERVED.system, valign), { now: this.now, data: compact(input) }))
  }

  note(cell: Rect, variant: NoteVariant, input: NoteInput, valign: VAlign = 'top'): string {
    const { width, ...rest } = input
    const size: Size = { w: Math.max(width ?? 0, RESERVED.note.w), h: RESERVED.note.h }
    return this.add(
      makeNode('note', place(cell, size, valign), { width, now: this.now, data: compact({ ...rest, variant }) }),
    )
  }

  module(cell: Rect, input: ModuleInput, valign: VAlign = 'top'): string {
    const { width, ...rest } = input
    const size: Size = { w: Math.max(width ?? 0, RESERVED.module.w), h: RESERVED.module.h }
    return this.add(makeNode('module', place(cell, size, valign), { width, now: this.now, data: compact(rest) }))
  }

  actor(cell: Rect, input: ActorInput, valign: VAlign = 'middle'): string {
    return this.add(makeNode('actor', place(cell, RESERVED.actor, valign), { now: this.now, data: compact(input) }))
  }

  link(source: string, target: string, kind: EdgeKind, opts: LinkOptions = {}): string {
    const { from, to, ...rest } = opts
    const edge = makeEdge(source, target, {
      sourceHandle: from ?? null,
      targetHandle: to ?? null,
      now: this.now,
      data: compact({ kind, ...rest }),
    })
    this.edges.push(edge)
    return edge.id
  }

  build(): BoardContent {
    // Zonas primero: quedan de fondo aunque el lienzo no ordene por zIndex.
    const zones = this.nodes.filter((n) => n.type === 'zone')
    const rest = this.nodes.filter((n) => n.type !== 'zone')
    return { nodes: [...zones, ...rest], edges: [...this.edges] }
  }
}

// ───────────────────────────── Ecosistema Walden ─────────────────────────────

function buildEcosistema(): BoardContent {
  const b = new BoardBuilder()

  b.header(
    'Ecosistema Walden — de hoy a mañana',
    'Cómo funciona hoy la operación y cómo proponemos que funcione mañana. Es un borrador vivo: editalo entre todos.',
    'Cómo leerlo: cada globo es un sistema · las líneas animadas muestran qué datos viajan · la doble flecha es sincronización · la línea rosa punteada marca qué reemplaza a qué.',
  )

  // Hoy y Mañana comparten filas: ECOMAP y Walden ERP quedan a la misma altura, con un
  // "carril" libre entre los dos para la flecha "reemplaza".
  const rows = [270, 270, 270]
  const hoy = zoneGrid({ x: 0, y: ZONES_TOP }, { cols: [240, 280, 280], rows, gapX: [120, 200], gapY: 110 })
  const man = zoneGrid(
    { x: rightOf(hoy.zone) + ZONE_GAP, y: ZONES_TOP },
    { cols: [280, 280, 280, 280], rows, gapX: [180, 180, 220], gapY: 110 },
  )

  // Abajo, dos zonas de notas del mismo ancho, alineadas con los bordes de arriba.
  const NOTE_W = 300
  const right = rightOf(man.zone)
  const bottomY = Math.max(bottomOf(hoy.zone), bottomOf(man.zone)) + ZONE_GAP
  const halfW = Math.floor((right - ZONE_GAP) / 2)
  const noteGrid: GridSpec = {
    cols: [NOTE_W, NOTE_W, NOTE_W, NOTE_W],
    rows: [230, 230],
    gapX: Math.floor((halfW - 2 * ZONE_PAD_X - 4 * NOTE_W) / 3),
    gapY: 50,
  }
  const sync = zoneGrid({ x: 0, y: bottomY }, noteGrid)
  const preg = zoneGrid({ x: right - sync.zone.w, y: bottomY }, noteGrid)

  b.zone(hoy.zone, {
    title: 'Hoy · Cómo funciona la operación',
    order: 1,
    accent: 'amber',
    description: 'Lo que se usa hoy y lo que necesitamos entender mejor.',
  })
  b.zone(man.zone, {
    title: 'Mañana · Ecosistema Walden',
    order: 2,
    accent: 'violet',
    description: 'Propuesta: un núcleo propio con todo conectado.',
  })
  b.zone(sync.zone, {
    title: 'Cómo sincronizar mejor',
    order: 3,
    accent: 'cyan',
    description: 'Buenas prácticas para que los canales no se desfasen.',
  })
  b.zone(preg.zone, {
    title: 'Preguntas abiertas',
    order: 4,
    accent: 'sky',
    description: 'Para responder junto con Brian y Valentin.',
  })

  // ── Hoy ──
  const brian = b.actor(hoy.cell(0, 0), {
    title: 'Brian',
    role: 'Director de Operaciones',
    userId: 'brian',
    description: 'Director de Operaciones. Marca las prioridades del proyecto.',
  })
  const valentin = b.actor(hoy.cell(0, 1), {
    title: 'Valentin',
    role: 'Operación Walden',
    userId: 'valentin',
    description: 'Lleva adelante toda la operación de Walden.',
  })
  b.note(
    hoy.cell(0, 2),
    'pregunta',
    {
      title: '¿Qué se hace a mano hoy?',
      description: '- Cargas dobles, planillas, copiar y pegar…\n- ¿Cuánto tiempo lleva por semana?',
      width: 240,
    },
    'middle',
  )
  b.note(
    hoy.cell(1, 0),
    'pregunta',
    {
      title: '¿Qué se desincroniza hoy?',
      description: '- ¿Stock, precios, pedidos?\n- ¿Cada cuánto pasa y cómo se enteran?\n- ¿Qué cuesta cuando pasa?',
      priority: 'alta',
      width: 240,
    },
    'middle',
  )
  const ecomap = b.system(hoy.cell(1, 1), {
    title: 'ECOMAP',
    status: 'reemplazar',
    icon: 'Layers',
    accent: 'rose',
    description: 'Gestión multicanal: hoy conecta Mercado Libre y Tienda Nube. Creemos que es Ecomm-App (a confirmar).',
    capabilities: ['Stock centralizado', 'Publicaciones', 'Pedidos', 'Facturación ARCA', 'Preguntas de ML', 'Reportes'],
  })
  b.note(
    hoy.cell(1, 2),
    'pregunta',
    {
      title: '¿Qué hace ECOMAP que no podemos perder?',
      description:
        '- ¿Es Ecomm-App (ecomm-app.com)? A confirmar\n- ¿Facturan desde ahí? ¿Usan sus reportes o las respuestas automáticas?',
      priority: 'alta',
      link: 'https://www.ecomm-app.com/',
      width: 240,
    },
    'middle',
  )
  const mlHoy = b.system(hoy.cell(2, 0), {
    title: 'Mercado Libre',
    status: 'externo',
    icon: 'Handshake',
    accent: 'yellow',
    description: 'Marketplace donde vende Walden. Hoy se conecta a través de ECOMAP.',
    capabilities: ['Publicaciones', 'Ventas', 'Preguntas', 'Mercado Envíos'],
  })
  const tnHoy = b.system(hoy.cell(2, 2), {
    title: 'Tienda Nube',
    status: 'externo',
    icon: 'Store',
    accent: 'blue',
    description: 'Tienda online propia. Hoy se conecta a través de ECOMAP.',
    capabilities: ['Productos y variantes', 'Ventas', 'Clientes'],
  })

  b.link(brian, valentin, 'relacion', { from: 'b', to: 't' })
  b.link(valentin, ecomap, 'relacion', { label: 'opera', from: 'r', to: 'l' })
  b.link(ecomap, mlHoy, 'sync', { label: 'publicaciones · stock · pedidos', from: 'r', to: 'l' })
  b.link(ecomap, tnHoy, 'sync', { label: 'publicaciones · stock · pedidos', from: 'r', to: 'l' })

  // ── Mañana ── (la celda (0, 1) queda libre: es el carril de "reemplaza")
  const clientes = b.actor(man.cell(0, 0), {
    title: 'Clientes mayoristas',
    role: 'Compran por mayor',
    accent: 'pink',
    description: '¿Cuántos son? ¿Cómo hacen sus pedidos hoy?',
  })
  const catalogo = b.system(man.cell(1, 0), {
    title: 'Catálogo Mayorista',
    status: 'nuevo',
    icon: 'ShoppingCart',
    accent: 'fuchsia',
    description: 'Tienda privada para mayoristas: ven sus precios, arman el carrito y el pedido entra directo al ERP.',
    capabilities: ['Precios por cliente', 'Carrito', 'Pedido directo al ERP', 'Estado del pedido', 'Repetir pedidos'],
  })
  b.note(
    man.cell(2, 0),
    'idea',
    {
      title: 'Todo pasa por el ERP',
      description:
        '- Ningún canal se habla directo con otro\n- El hub traduce y controla cada intercambio\n- Un canal nuevo se enchufa al hub',
      width: 240,
    },
    'middle',
  )
  const mlMan = b.system(man.cell(3, 0), {
    title: 'Mercado Libre',
    status: 'externo',
    icon: 'Handshake',
    accent: 'yellow',
    description: 'Integración directa por la API oficial: el ERP publica stock y precios; entran pedidos y preguntas.',
    capabilities: ['Publicaciones', 'Pedidos', 'Preguntas', 'Envíos', 'Facturas'],
  })
  const erp = b.system(man.cell(1, 1), {
    title: 'Walden ERP',
    status: 'nuevo',
    icon: 'Boxes',
    accent: 'violet',
    description: 'El núcleo: una sola fuente de verdad para productos, stock, precios, pedidos y facturas.',
    capabilities: [
      'Productos y SKUs',
      'Stock multi-depósito',
      'Listas de precios',
      'Pedidos omnicanal',
      'Clientes',
      'Facturación electrónica',
      'Reportes',
    ],
  })
  const hub = b.system(man.cell(2, 1), {
    title: 'Hub de integraciones',
    status: 'nuevo',
    icon: 'Waypoints',
    accent: 'cyan',
    description: 'Conecta el ERP con cada canal: recibe avisos al instante, reintenta si algo falla y concilia todo cada noche.',
    capabilities: ['Webhooks', 'Reconciliación', 'Cola de reintentos', 'Registro de cada sync', 'Alertas'],
  })
  const arca = b.system(man.cell(0, 2), {
    title: 'ARCA',
    status: 'externo',
    icon: 'Landmark',
    accent: 'sky',
    description: 'Propuesta: el ERP factura directo con los web services de ARCA (CAE), factura A o B según el cliente.',
    capabilities: ['CAE online', 'Factura A / B', 'Notas de crédito', 'Contingencia (CAEA)'],
    tags: ['a validar'],
  })
  const wms = b.system(man.cell(1, 2), {
    title: 'WMS',
    status: 'nuevo',
    icon: 'Warehouse',
    accent: 'teal',
    description: 'Gestión del depósito: cada producto en su ubicación y cada pedido preparado y controlado con escáner.',
    capabilities: ['Recepción', 'Ubicaciones', 'Picking', 'Packing', 'Despacho', 'Inventario cíclico'],
  })
  const deposito = b.actor(man.cell(2, 2), {
    title: 'Equipo de depósito',
    role: 'Recepción, armado y despacho',
    accent: 'teal',
    description: '¿Cuántas personas? ¿Con qué herramientas trabajan hoy?',
  })
  const tnMan = b.system(man.cell(3, 2), {
    title: 'Tienda Nube',
    status: 'externo',
    icon: 'Store',
    accent: 'blue',
    description: 'Integración directa por la API oficial: productos, variantes, stock por ubicación y pedidos.',
    capabilities: ['Productos y variantes', 'Stock por ubicación', 'Pedidos', 'Clientes'],
  })

  b.link(clientes, catalogo, 'relacion', { label: 'arman su pedido', from: 'r', to: 'l' })
  b.link(catalogo, erp, 'datos', { label: 'pedidos mayoristas', from: 'b', to: 't' })
  b.link(erp, wms, 'sync', { label: 'stock · órdenes de preparación', from: 'b', to: 't' })
  b.link(erp, hub, 'sync', { from: 'r', to: 'l' })
  b.link(hub, mlMan, 'sync', { label: 'stock · precios · pedidos · preguntas', from: 'r', to: 'l' })
  b.link(hub, tnMan, 'sync', { label: 'stock · precios · pedidos', from: 'r', to: 'l' })
  b.link(erp, arca, 'datos', { label: 'facturas (CAE)', from: 'l', to: 't' })
  b.link(deposito, wms, 'relacion', { label: 'opera', from: 'l', to: 'r' })
  // Cruza de zona: el ERP nuevo reemplaza a ECOMAP.
  b.link(erp, ecomap, 'reemplaza', { label: 'reemplaza', from: 'l', to: 'r' })

  // ── Cómo sincronizar mejor ──
  const syncNotes: Array<{ variant: NoteVariant; input: NoteInput }> = [
    {
      variant: 'decision',
      input: {
        title: 'Una sola fuente de verdad',
        description:
          '- El ERP es dueño del stock y los precios\n- ML y Tienda Nube reflejan lo que publica el ERP\n- Disponible = físico − reservado − stock de seguridad',
        tags: ['a validar'],
      },
    },
    {
      variant: 'decision',
      input: {
        title: 'Un SKU maestro por variante',
        description:
          '- Cada variante tiene un único SKU en el ERP\n- Se vincula con su publicación en ML y su variante en Tienda Nube\n- Sin vínculo, no se publica',
        tags: ['a validar'],
      },
    },
    {
      variant: 'idea',
      input: {
        title: 'Avisos al instante + control nocturno',
        description:
          '- Los canales avisan cada cambio (webhooks)\n- Cada noche se compara todo: stock, precios y pedidos\n- Si un aviso se pierde, la conciliación lo recupera',
      },
    },
    {
      variant: 'idea',
      input: {
        title: 'Reservar stock apenas entra un pedido',
        description:
          '- Se reserva al entrar, venga del canal que venga\n- Se descuenta al facturar o despachar\n- Se libera si se cancela',
      },
    },
    {
      variant: 'idea',
      input: {
        title: 'Reintentos y registro de cada sync',
        description:
          '- Si algo falla, se reintenta solo, con esperas crecientes\n- Queda registrado qué se mandó, cuándo y con qué resultado\n- Nada se pierde en silencio',
      },
    },
    {
      variant: 'idea',
      input: {
        title: 'Alertas cuando algo falla',
        description:
          '- Si un pedido no entró o una factura no salió\n- Si el stock de un canal no coincide con el ERP\n- Panel con demoras y errores por canal',
      },
    },
    {
      variant: 'idea',
      input: {
        title: 'Respetar los límites de cada canal',
        description:
          '- ML y Tienda Nube limitan cuántas consultas aceptan\n- Ej.: Tienda Nube, unas 2 por segundo\n- Cambios en lotes y a ritmo controlado',
      },
    },
    {
      variant: 'dato',
      input: {
        title: 'Lo que ya sabemos de las APIs',
        description:
          '- ML reintenta cada aviso solo durante 1 hora\n- Tienda Nube reintenta hasta 48 horas\n- Tienda Nube no parece avisar cambios de stock: hay que conciliar (a confirmar)',
        link: 'https://developers.mercadolibre.com.ar/es_ar/productos-recibe-notificaciones',
      },
    },
  ]
  syncNotes.forEach(({ variant, input }, i) =>
    b.note(sync.cell(i % 4, Math.floor(i / 4)), variant, { ...input, width: NOTE_W }),
  )

  // ── Preguntas abiertas ──
  const preguntas: NoteInput[] = [
    {
      title: '¿Cuántos depósitos manejan?',
      description:
        '- ¿Dónde está cada uno?\n- ¿Tienen stock en Full de Mercado Libre?\n- ¿Se mueve mercadería entre depósitos?',
    },
    {
      title: '¿Cuántos productos y variantes?',
      description: '- ¿Cuántos SKUs activos, contando cada variante?\n- ¿Tienen código de barras?\n- ¿Venden combos o kits?',
    },
    {
      title: '¿Cómo se factura hoy?',
      description:
        '- ¿Desde ECOMAP, el facturador de ML u otro sistema?\n- ¿Qué comprobantes (A, B)?\n- ¿Cuántos puntos de venta y CUIT?',
    },
    {
      title: '¿Cómo son los precios mayoristas?',
      description: '- ¿Una lista general o una por cliente?\n- ¿Descuentos por cantidad o mínimos de compra?\n- ¿Hay cuenta corriente?',
    },
    {
      title: '¿Quién arma los pedidos y cómo?',
      description: '- ¿Cuántas personas en el depósito?\n- ¿Con papel, planilla o escáner?\n- ¿Cuántos pedidos por día?',
    },
    {
      title: '¿Cómo se hacen los envíos?',
      description: '- En ML: ¿Colecta, Flex, Full, correo?\n- En Tienda Nube: ¿qué transportes?\n- ¿Y a los mayoristas?',
    },
    {
      title: '¿Cómo se manejan las devoluciones?',
      description: '- ¿Quién las recibe y las revisa?\n- ¿Vuelven a stock o van a merma?\n- ¿Se hace nota de crédito?',
    },
    {
      title: '¿Qué reportes miran todos los días?',
      description: '- ¿Ventas, stock, rentabilidad por canal?\n- ¿Dónde los miran hoy?\n- ¿Qué les gustaría ver y hoy no pueden?',
    },
  ]
  preguntas.forEach((input, i) =>
    b.note(preg.cell(i % 4, Math.floor(i / 4)), 'pregunta', { ...input, width: NOTE_W }),
  )

  return b.build()
}

// ───────────────────────────── Roadmap ─────────────────────────────

type ModuleSpec = { title: string; icon: IconKey; description: string }

function buildRoadmap(): BoardContent {
  const b = new BoardBuilder()

  b.header(
    'Roadmap del proyecto',
    'Propuesta de fases para validar juntos: cada fase deja algo funcionando y nada se apaga hasta que lo nuevo esté probado.',
    'Las líneas ámbar punteadas son dependencias (A necesita a B). El avance de cada módulo se actualiza desde el panel de la derecha.',
  )

  // Cada fase: 6 filas de módulos + 1 fila para una nota. Todas las zonas miden lo mismo de alto.
  const MOD_W = 300
  const rows = [90, 90, 90, 90, 90, 90, 230]
  const gapY = [30, 30, 30, 30, 30, 50]
  const oneCol: GridSpec = { cols: [MOD_W], rows, gapX: 0, gapY }
  const twoCols: GridSpec = { cols: [MOD_W, MOD_W], rows, gapX: 60, gapY }
  const NOTE_ROW = rows.length - 1

  let nextX = 0
  const phase = (spec: GridSpec): ZoneGrid => {
    const z = zoneGrid({ x: nextX, y: ZONES_TOP }, spec)
    nextX = rightOf(z.zone) + ZONE_GAP
    return z
  }
  const f0 = phase(oneCol)
  const f1 = phase(twoCols)
  const f2 = phase(oneCol)
  const f3 = phase(oneCol)
  const f4 = phase(oneCol)

  b.zone(f0.zone, {
    title: 'Fase 0 · Descubrimiento',
    order: 1,
    accent: 'sky',
    description: 'Entender bien la operación antes de construir.',
  })
  b.zone(f1.zone, {
    title: 'Fase 1 · ERP núcleo + integraciones (adiós ECOMAP)',
    order: 2,
    accent: 'violet',
    description: 'El corazón del sistema y la conexión con los canales.',
  })
  b.zone(f2.zone, {
    title: 'Fase 2 · WMS',
    order: 3,
    accent: 'teal',
    description: 'Depósito ordenado y pedidos controlados con escáner.',
  })
  b.zone(f3.zone, {
    title: 'Fase 3 · Catálogo Mayorista',
    order: 4,
    accent: 'fuchsia',
    description: 'Los mayoristas hacen su pedido online.',
  })
  b.zone(f4.zone, {
    title: 'Fase 4 · Mejora continua',
    order: 5,
    accent: 'amber',
    description: 'Medir, automatizar y sumar lo que haga falta.',
  })

  const mods = (z: ZoneGrid, col: number, accent: Accent, specs: ModuleSpec[]): string[] =>
    specs.map((s, row) => b.module(z.cell(col, row), { ...s, accent, progress: 0, width: MOD_W }))

  // ── Fase 0 ──
  const [, inventario, , accesos, usoEcomap] = mods(f0, 0, 'sky', [
    { title: 'Relevamiento de la operación', icon: 'Users', description: 'Recorrido de punta a punta con Brian y Valentin.' },
    {
      title: 'Inventario de datos',
      icon: 'Database',
      description: 'Productos, variantes, clientes y precios: de dónde salen y en qué estado están.',
    },
    { title: 'Mapa de procesos de hoy', icon: 'Workflow', description: 'Venta, preparación, envío, facturación y devoluciones.' },
    {
      title: 'Accesos a ML, Tienda Nube y ARCA',
      icon: 'Lock',
      description: 'Apps de desarrollador y certificado digital para facturar.',
    },
    { title: 'Qué usamos hoy de ECOMAP', icon: 'ClipboardList', description: 'Funciones que no podemos perder en el cambio.' },
    { title: 'Hito: alcance y prioridades acordados', icon: 'Flag', description: 'Cierre de la fase con Brian y Valentin.' },
  ])
  b.note(f0.cell(0, NOTE_ROW), 'pregunta', {
    title: '¿Hay alguna fecha que nos apure?',
    description: '- Temporada alta, renovación de ECOMAP…\n- ¿Qué no puede fallar durante el cambio?',
    width: MOD_W,
  })

  // ── Fase 1 ── (columna izquierda: núcleo; derecha: stock, pedidos e integraciones)
  const [productos, , , facturacion, migracion, paralelo] = mods(f1, 0, 'violet', [
    { title: 'Productos, variantes y SKUs', icon: 'Package', description: 'Catálogo maestro con un SKU único por variante.' },
    { title: 'Clientes', icon: 'Users', description: 'Minoristas y mayoristas, con sus datos fiscales.' },
    { title: 'Listas de precios', icon: 'Tags', description: 'Por canal y por cliente, con vigencia.' },
    {
      title: 'Facturación electrónica (ARCA)',
      icon: 'ReceiptText',
      description: 'CAE por web service, notas de crédito y PDF con QR.',
    },
    { title: 'Migración desde ECOMAP', icon: 'RefreshCw', description: 'Productos, clientes e historial que haga falta.' },
    { title: 'Marcha en paralelo', icon: 'ArrowLeftRight', description: 'Los dos sistemas a la vez hasta confiar en el nuevo.' },
  ])
  const [stock, pedidos, , , , apagado] = mods(f1, 1, 'violet', [
    { title: 'Stock multi-depósito y reservas', icon: 'Boxes', description: 'Disponible = físico − reservado − seguridad.' },
    { title: 'Pedidos omnicanal', icon: 'ClipboardList', description: 'ML, Tienda Nube y mayoristas en una sola bandeja.' },
    { title: 'Integración Mercado Libre', icon: 'Handshake', description: 'Publicaciones, stock, precios, pedidos y preguntas.' },
    { title: 'Integración Tienda Nube', icon: 'Store', description: 'Productos, variantes, stock y pedidos.' },
    {
      title: 'Hub: avisos, reintentos y conciliación',
      icon: 'Waypoints',
      description: 'Webhooks, cola de reintentos y control nocturno.',
    },
    { title: 'Hito: apagamos ECOMAP', icon: 'Flag', description: 'Recién cuando todo lo nuevo esté probado.' },
  ])
  b.note(f1.span(0, NOTE_ROW, 1, NOTE_ROW), 'decision', {
    title: 'Arrancamos por el núcleo',
    description:
      'Propuesta: sin un ERP estable no hay sincronización confiable. Primero productos, stock, pedidos y facturación; después WMS y mayorista.',
    tags: ['a validar'],
    width: MOD_W * 2 + 60,
  })

  // ── Fase 2 ──
  const [ubicaciones, , , despacho] = mods(f2, 0, 'teal', [
    { title: 'Mapa de ubicaciones', icon: 'MapPin', description: 'Pasillo, estante, nivel y posición.' },
    { title: 'Recepción con escáner', icon: 'ScanBarcode', description: 'Ingreso contra orden de compra o remito.' },
    { title: 'Picking y packing', icon: 'PackageCheck', description: 'Preparación guiada y control por escaneo.' },
    { title: 'Despacho y etiquetas', icon: 'Truck', description: 'Agrupado por transporte o modalidad (Colecta, Flex, correo).' },
    { title: 'Inventario cíclico y devoluciones', icon: 'PackageSearch', description: 'Conteos parciales sin frenar la operación.' },
    { title: 'Hito: depósito operando con WMS', icon: 'Flag', description: 'Todo movimiento de stock pasa por el WMS.' },
  ])
  b.note(f2.cell(0, NOTE_ROW), 'pregunta', {
    title: '¿Con qué se escanea?',
    description: '- ¿Lectores, celulares o colectoras?\n- ¿Los productos ya tienen código de barras?',
    width: MOD_W,
  })

  // ── Fase 3 ──
  const [, , , , estadoPedido] = mods(f3, 0, 'fuchsia', [
    { title: 'Acceso privado para clientes', icon: 'Lock', description: 'Cada cliente ve solo sus precios y condiciones.' },
    { title: 'Precios y condiciones por cliente', icon: 'BadgeDollarSign', description: 'Usa las listas de precios del ERP (Fase 1).' },
    { title: 'Carrito y pedido rápido', icon: 'ShoppingCart', description: 'Por SKU, repitiendo un pedido o subiendo una planilla.' },
    { title: 'Pedido directo al ERP', icon: 'Workflow', description: 'Entra como pedido y reserva stock (Fase 1).' },
    {
      title: 'Estado del pedido y facturas',
      icon: 'Bell',
      description: 'Recibido, en preparación, despachado; facturas para descargar.',
    },
    { title: 'Hito: primeros pedidos mayoristas online', icon: 'Flag', description: 'Con un grupo chico de clientes primero.' },
  ])
  b.note(f3.cell(0, NOTE_ROW), 'pregunta', {
    title: '¿Cómo piden hoy los mayoristas?',
    description: '- ¿WhatsApp, mail, planilla, visita?\n- ¿Cuántos clientes y cada cuánto compran?',
    width: MOD_W,
  })

  // ── Fase 4 ──
  mods(f4, 0, 'amber', [
    { title: 'Tablero diario', icon: 'LayoutDashboard', description: 'Ventas, stock y pedidos de un vistazo.' },
    { title: 'Alertas automáticas', icon: 'Bell', description: 'Stock bajo, pedidos trabados, errores de sincronización.' },
    { title: 'Rentabilidad por canal', icon: 'ChartPie', description: 'Qué deja cada venta en ML, Tienda Nube y mayorista.' },
    { title: 'Automatizaciones', icon: 'Zap', description: 'Tareas repetitivas que hoy se hacen a mano.' },
    { title: 'Nuevos canales', icon: 'Globe', description: 'Si se suma otro canal, se enchufa al hub.' },
    { title: 'Mejoras según el uso real', icon: 'Sparkles', description: 'Lo que vaya pidiendo el equipo.' },
  ])
  b.note(f4.cell(0, NOTE_ROW), 'idea', {
    title: 'Medir antes de mejorar',
    description: '- Definir juntos 3 a 5 indicadores\n- Mirarlos todas las semanas y ajustar',
    width: MOD_W,
  })

  // Dependencias (A depende de B): siempre entre fases vecinas, de derecha a izquierda,
  // para que las líneas no crucen módulos.
  const dependeDe = (a: string, bId: string) => b.link(a, bId, 'depende', { from: 'l', to: 'r' })
  dependeDe(productos, inventario)
  dependeDe(facturacion, accesos)
  dependeDe(migracion, usoEcomap)
  dependeDe(apagado, paralelo)
  dependeDe(ubicaciones, stock)
  dependeDe(despacho, pedidos)
  dependeDe(estadoPedido, despacho)

  return b.build()
}

// ───────────────────────────── Ideas y preguntas ─────────────────────────────

function buildBrainstorm(): BoardContent {
  const b = new BoardBuilder()

  b.header(
    'Ideas y preguntas',
    'Doble clic en un lugar vacío para agregar una nota y arrastrala a la zona que corresponda.',
    'Tip: desde el panel de la derecha cambiás el tipo de nota (idea, pregunta, problema, decisión) y sumás tu voto 👍.',
  )

  // Fila 0: consigna de la zona · fila 1: notas iniciales · fila 2: lugar libre para las nuevas.
  const NOTE_W = 260
  const spec: GridSpec = { cols: [NOTE_W, NOTE_W, NOTE_W], rows: [40, 230, 230], gapX: 50, gapY: [24, 50] }
  const dolores = zoneGrid({ x: 0, y: ZONES_TOP }, spec)
  const ideas = zoneGrid({ x: rightOf(dolores.zone) + ZONE_GAP, y: ZONES_TOP }, spec)
  const preguntas = zoneGrid({ x: 0, y: bottomOf(dolores.zone) + ZONE_GAP }, spec)
  const decisiones = zoneGrid({ x: ideas.zone.x, y: preguntas.zone.y }, spec)

  const section = (
    z: ZoneGrid,
    zone: ZoneInput,
    hint: string,
    variant: NoteVariant,
    notes: Array<Omit<NoteInput, 'width'>>,
  ): void => {
    b.zone(z.zone, zone)
    const hintRect = z.span(0, 0, 2, 0)
    b.text({ x: hintRect.x, y: hintRect.y }, hintRect.w, hint, 'sm')
    notes.forEach((n, i) => b.note(z.cell(i, 1), variant, { ...n, width: NOTE_W }))
  }

  section(
    dolores,
    { title: 'Dolores actuales', order: 1, accent: 'rose' },
    '¿Qué duele hoy? Lo que frena, genera errores o lleva tiempo de más.',
    'problema',
    [
      {
        title: '¿Stock que no coincide entre canales?',
        description: 'Hipótesis a validar: ventas sin stock o publicaciones pausadas de más. ¿Pasa? ¿Cada cuánto?',
        tags: ['a validar'],
      },
      {
        title: '¿Tareas que se hacen a mano?',
        description: 'Cargas dobles, planillas, copiar y pegar entre sistemas. ¿Cuáles y cuánto tiempo llevan?',
        tags: ['a validar'],
      },
      {
        title: '¿Pedidos mayoristas por fuera del sistema?',
        description: '¿Llegan por WhatsApp o mail y se cargan a mano? ¿Se escapan errores?',
        tags: ['a validar'],
      },
    ],
  )
  section(
    ideas,
    { title: 'Ideas', order: 2, accent: 'yellow' },
    'Cualquier idea suma. Después las votamos con 👍.',
    'idea',
    [
      {
        title: 'Un solo stock para todos los canales',
        description: 'El ERP manda: ML, Tienda Nube y el catálogo mayorista muestran lo mismo.',
      },
      {
        title: 'Escanear todo en el depósito',
        description: 'Recepción, picking y despacho con código de barras: menos errores.',
      },
      {
        title: 'Alertas antes que reclamos',
        description: 'Que el sistema avise si algo no sincronizó antes de que se entere un cliente.',
      },
    ],
  )
  section(
    preguntas,
    { title: 'Preguntas', order: 3, accent: 'sky' },
    'Lo que todavía no sabemos y tenemos que responder.',
    'pregunta',
    [
      {
        title: '¿Qué no puede fallar nunca?',
        description: 'La tarea más crítica del día a día: ahí ponemos el foco primero.',
      },
      {
        title: '¿Cómo sería un día perfecto de operación?',
        description: 'Si todo funcionara solo, ¿qué cambiaría para Brian y para Valentin?',
      },
      {
        title: '¿Qué número miran primero cada mañana?',
        description: 'Ventas, pedidos pendientes, stock… Eso va al tablero principal.',
      },
    ],
  )
  section(
    decisiones,
    { title: 'Decisiones', order: 4, accent: 'emerald' },
    'Lo que acordamos, con el porqué. Si algo cambia, se actualiza acá.',
    'decision',
    [
      {
        title: 'Primero el núcleo, después WMS y mayorista',
        description: 'Propuesta: sin un ERP estable no hay sincronización confiable.',
        tags: ['a validar'],
      },
      {
        title: 'ECOMAP sigue hasta que lo nuevo funcione',
        description: 'Propuesta: convivencia en paralelo y apagado recién cuando todo esté probado.',
        tags: ['a validar'],
      },
    ],
  )

  return b.build()
}

// ───────────────────────────── Registro ─────────────────────────────

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'blank',
    name: 'En blanco',
    emoji: '✨',
    description: 'Lienzo vacío para arrancar de cero.',
    build: () => ({ nodes: [], edges: [] }),
  },
  {
    id: 'ecosistema',
    name: 'Ecosistema Walden',
    emoji: '🌐',
    description:
      'El mapa de hoy (ECOMAP, Mercado Libre y Tienda Nube) y la propuesta de mañana: ERP, WMS, Catálogo Mayorista e integraciones.',
    build: buildEcosistema,
  },
  {
    id: 'roadmap',
    name: 'Roadmap del proyecto',
    emoji: '🗺️',
    description: 'Fases de trabajo con entregables y dependencias: del descubrimiento a la mejora continua.',
    build: buildRoadmap,
  },
  {
    id: 'brainstorm',
    name: 'Ideas y preguntas',
    emoji: '💡',
    description: 'Dolores, ideas, preguntas y decisiones para completar y votar entre todos.',
    build: buildBrainstorm,
  },
]

export function getTemplate(id: TemplateId): TemplateDef | undefined {
  return TEMPLATES.find((t) => t.id === id)
}

export function templateMetas(): TemplateMeta[] {
  return TEMPLATES.map(({ id, name, emoji, description }) => ({ id, name, emoji, description }))
}
