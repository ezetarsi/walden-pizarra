/**
 * Tipos compartidos entre cliente y servidor.
 *
 * IMPORTANTE: los datos de nodos/aristas se declaran con `type` (no `interface`)
 * porque React Flow exige que `data` sea asignable a `Record<string, unknown>`,
 * y las interfaces no lo son.
 */

// ───────────────────────────── Usuarios ─────────────────────────────

export type PublicUser = {
  /** Igual al username (ej. "brian"). */
  id: string
  username: string
  displayName: string
  /** Rol descriptivo, ej. "Director de Operaciones". */
  role: string
  /** Color hex (#rrggbb) para avatar, cursor y anillos de presencia. */
  color: string
  /** 1–2 letras para el avatar. */
  initials: string
}

// ───────────────────────────── Catálogo ─────────────────────────────

export const NODE_KINDS = ['system', 'note', 'module', 'actor', 'zone', 'text'] as const
export type NodeKind = (typeof NODE_KINDS)[number]

export const ACCENTS = [
  'violet', 'indigo', 'blue', 'sky', 'cyan', 'teal', 'emerald', 'lime',
  'yellow', 'amber', 'orange', 'red', 'rose', 'pink', 'fuchsia', 'slate',
] as const
export type Accent = (typeof ACCENTS)[number]

/** Estado de un sistema dentro del mapa. */
export const SYSTEM_STATUSES = ['actual', 'reemplazar', 'externo', 'nuevo', 'construccion', 'produccion'] as const
export type SystemStatus = (typeof SYSTEM_STATUSES)[number]

export const NOTE_VARIANTS = ['idea', 'pregunta', 'problema', 'decision', 'dato'] as const
export type NoteVariant = (typeof NOTE_VARIANTS)[number]

export const PRIORITIES = ['alta', 'media', 'baja'] as const
export type Priority = (typeof PRIORITIES)[number]

export const TEXT_SIZES = ['sm', 'md', 'lg', 'xl'] as const
export type TextSize = (typeof TEXT_SIZES)[number]

/**
 * Íconos curados (nombres exactos de componentes de lucide-react).
 * El cliente mapea cada clave a su componente en src/board/catalog.ts.
 */
export const ICON_KEYS = [
  'Boxes', 'Box', 'Package', 'PackageCheck', 'PackageSearch', 'Warehouse', 'Forklift', 'Container',
  'Store', 'ShoppingCart', 'ShoppingBag', 'Truck', 'Handshake', 'Receipt', 'ReceiptText', 'FileText',
  'FileSpreadsheet', 'Calculator', 'BadgeDollarSign', 'CreditCard', 'Wallet', 'Landmark', 'Scale',
  'Users', 'User', 'Building2', 'Factory', 'Database', 'Server', 'Cloud', 'Globe', 'Link', 'Plug',
  'Webhook', 'RefreshCw', 'ArrowLeftRight', 'Workflow', 'Network', 'Waypoints', 'Layers', 'LayoutGrid',
  'LayoutDashboard', 'ChartColumn', 'ChartLine', 'ChartPie', 'Tag', 'Tags', 'ClipboardList',
  'ScanBarcode', 'Barcode', 'QrCode', 'MapPin', 'Mail', 'MessageCircle', 'Bell', 'Settings', 'Shield',
  'Lock', 'Zap', 'Sparkles', 'Bot', 'Brain', 'Lightbulb', 'Target', 'Rocket', 'Flag', 'Calendar',
  'Clock', 'Smartphone', 'Monitor', 'Printer', 'Cpu', 'Puzzle', 'BookOpen',
] as const
export type IconKey = (typeof ICON_KEYS)[number]

// ───────────────────────────── Nodos ─────────────────────────────

export type XY = { x: number; y: number }

export type NodeComment = {
  id: string
  userId: string
  text: string
  createdAt: number
}

/** Campos comunes a todos los tipos de nodo. */
export type NodeDataBase = {
  title: string
  /** Texto multilínea. Líneas que empiezan con "- " se muestran como viñetas. */
  description?: string
  /** Si falta, se usa el acento por defecto (ver resolveAccent en shared/defaults.ts). */
  accent?: Accent
  tags?: string[]
  priority?: Priority
  /** id del usuario responsable. */
  owner?: string
  /** ids de usuarios que votaron (+1). */
  votes?: string[]
  comments?: NodeComment[]
  /** URL opcional (documentación, ticket, etc.). */
  link?: string
  createdBy?: string
  createdAt?: number
  updatedBy?: string
  updatedAt?: number
}

/** Un sistema: ECOMAP, Mercado Libre, Tienda Nube, ERP Walden, WMS… El "globo" principal del mapa. */
export type SystemData = NodeDataBase & {
  kind: 'system'
  status: SystemStatus
  icon?: IconKey
  /** Capacidades / funciones del sistema, se muestran como chips. */
  capabilities?: string[]
}

/** Nota tipo post-it: idea, pregunta, problema (dolor), decisión o dato. */
export type NoteData = NodeDataBase & {
  kind: 'note'
  variant: NoteVariant
}

/** Módulo o funcionalidad (ej. "Facturación electrónica", "Picking"). */
export type ModuleData = NodeDataBase & {
  kind: 'module'
  icon?: IconKey
  /** 0–100 */
  progress?: number
}

/** Persona o rol (Brian, Valentin, Depósito, Clientes mayoristas…). */
export type ActorData = NodeDataBase & {
  kind: 'actor'
  role?: string
  /** Si el actor es un usuario real, su id (para mostrar su avatar/color). */
  userId?: string
}

/** Zona/marco que agrupa visualmente (ej. "Hoy", "Mañana"). Al arrastrarla se mueve su contenido. */
export type ZoneData = NodeDataBase & {
  kind: 'zone'
  /** Orden en el modo presentación (ascendente). Sin valor → orden por posición. */
  order?: number
}

/** Texto libre / título grande sobre el lienzo. */
export type TextData = NodeDataBase & {
  kind: 'text'
  size: TextSize
}

export type WNodeData = SystemData | NoteData | ModuleData | ActorData | ZoneData | TextData
export type NodeDataOf<K extends NodeKind> = Extract<WNodeData, { kind: K }>

/** Forma persistida de un nodo (en Yjs y en snapshots/plantillas). `type` siempre === `data.kind`. */
export type StoredNode = {
  id: string
  type: NodeKind
  position: XY
  /** Ancho fijo (si el usuario lo redimensionó o el tipo lo requiere, ej. zonas). */
  width?: number
  /** Alto fijo. Solo se persiste para zonas; el resto crece según su contenido. */
  height?: number
  zIndex?: number
  data: WNodeData
}

// ───────────────────────────── Conexiones ─────────────────────────────

/** Semántica de la conexión. Define el estilo visual. */
export const EDGE_KINDS = ['datos', 'sync', 'reemplaza', 'depende', 'relacion'] as const
export type EdgeKind = (typeof EDGE_KINDS)[number]

export const EDGE_PATHS = ['curva', 'recta', 'escalon'] as const
export type EdgePath = (typeof EDGE_PATHS)[number]

/** Ids de handles: t=arriba, r=derecha, b=abajo, l=izquierda. */
export const HANDLE_IDS = ['t', 'r', 'b', 'l'] as const
export type HandleId = (typeof HANDLE_IDS)[number]

export type EdgeData = {
  kind: EdgeKind
  label?: string
  accent?: Accent
  path?: EdgePath
  /** Nota larga (se ve en el inspector). */
  note?: string
  createdBy?: string
  createdAt?: number
  updatedBy?: string
  updatedAt?: number
}

export type StoredEdge = {
  id: string
  source: string
  target: string
  sourceHandle?: string | null
  targetHandle?: string | null
  data: EdgeData
}

export type BoardContent = {
  nodes: StoredNode[]
  edges: StoredEdge[]
}

// ───────────────────────────── Presencia (Yjs awareness) ─────────────────────────────

export type PresenceUser = {
  id: string
  name: string
  color: string
  initials: string
}

export type Viewport = { x: number; y: number; zoom: number }

/** Estado local que cada cliente publica vía awareness.setLocalState(). */
export type AwarenessState = {
  user: PresenceUser
  /** Posición del puntero en coordenadas del lienzo (flow), o null si está fuera. */
  cursor?: XY | null
  /** ids de nodos seleccionados. */
  selection?: string[]
  /** id del nodo cuyo texto está editando. */
  editing?: string | null
  /** Viewport actual (transform de React Flow). */
  viewport?: Viewport
  /**
   * Área visible en coordenadas de lienzo. Es lo que usa quien "sigue" a otra persona
   * (fitBounds sobre este rectángulo), porque las pantallas tienen tamaños distintos.
   */
  viewRect?: { x: number; y: number; width: number; height: number }
  /** Si está presentando, índice de la zona actual. */
  presenting?: { index: number; total: number; title: string } | null
}

// ───────────────────────────── API REST ─────────────────────────────

export type PreviewShape = {
  x: number
  y: number
  w: number
  h: number
  kind: NodeKind
  accent: Accent
}

export type BoardSummary = {
  id: string
  name: string
  emoji: string
  description: string
  createdBy: string | null
  createdAt: number
  updatedAt: number
  updatedBy: string | null
  nodeCount: number
  edgeCount: number
  /** Formas simplificadas para dibujar la miniatura (coordenadas de lienzo, sin normalizar). */
  preview: PreviewShape[]
  /** ids de usuarios conectados ahora mismo a esta pizarra. */
  activeUsers: string[]
}

export type SnapshotMeta = {
  id: string
  boardId: string
  label: string
  auto: boolean
  createdBy: string | null
  createdAt: number
  nodeCount: number
  edgeCount: number
  /** Miniatura (computePreview con tope de 200 formas). Falta en versiones guardadas antes de tenerla. */
  preview?: PreviewShape[]
}

export const TEMPLATE_IDS = ['blank', 'ecosistema', 'roadmap', 'brainstorm'] as const
export type TemplateId = (typeof TEMPLATE_IDS)[number]

export type TemplateMeta = {
  id: TemplateId
  name: string
  emoji: string
  description: string
}

export type ApiError = { error: string }

// Requests
export type LoginRequest = { username: string; password: string }
export type ChangePasswordRequest = { currentPassword: string; newPassword: string }
export type CreateBoardRequest = { name: string; emoji?: string; description?: string; template?: TemplateId }
export type UpdateBoardRequest = { name?: string; emoji?: string; description?: string }
export type CreateSnapshotRequest = { label?: string }

// Responses
export type MeResponse = { user: PublicUser }
/** GET /api/auth/session: como /me pero sin 401 (user = null si no hay sesión). */
export type SessionResponse = { user: PublicUser | null }
export type UsersResponse = { users: PublicUser[] }
export type BoardsResponse = { boards: BoardSummary[] }
export type BoardResponse = { board: BoardSummary }
export type SnapshotsResponse = { snapshots: SnapshotMeta[] }
export type SnapshotResponse = { snapshot: SnapshotMeta; content: BoardContent }
export type TemplatesResponse = { templates: TemplateMeta[] }
