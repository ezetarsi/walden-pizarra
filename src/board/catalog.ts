/**
 * Catálogo visual del cliente: etiquetas, íconos y colores de cada tipo de nodo,
 * estado, variante y tipo de conexión. Fuente única de verdad para la UI.
 */
import {
  ArrowLeftRight, BadgeDollarSign, Barcode, BookOpen, Bot, Box, Boxes, Brain, Building2, Calculator,
  Calendar, ChartColumn, ChartLine, ChartPie, CircleCheck, CircleHelp, ClipboardList, Clock, Cloud,
  Container, CreditCard, Cpu, Database, Factory, FileSpreadsheet, FileText, Flag, Forklift, Frame, Globe,
  Handshake, Landmark, Layers, LayoutDashboard, LayoutGrid, Lightbulb, Link, Lock, Mail, MapPin,
  MessageCircle, Monitor, Network, Package, PackageCheck, PackageSearch, Plug, Printer, Puzzle, QrCode,
  Receipt, ReceiptText, RefreshCw, Rocket, Scale, ScanBarcode, Server, Settings, Shield, ShoppingBag,
  ShoppingCart, Smartphone, Sparkles, StickyNote, Store, Tag, Tags, Target, TriangleAlert, Truck, Type,
  User, Users, Wallet, Warehouse, Waypoints, Webhook, Workflow, Zap, Bell, NotebookPen,
  type LucideIcon,
} from 'lucide-react'
import type {
  Accent, EdgeKind, EdgePath, IconKey, NodeKind, NoteVariant, Priority, SystemStatus, TextSize,
} from '@shared/types'

// ───────────────────────────── Colores ─────────────────────────────

// Viven en @/lib/accents (hoja sin íconos, la usa también el dashboard); se re-exportan acá
// para que el código de la pizarra siga importando todo del catálogo.
export { ACCENT_HEX, ACCENT_LABEL } from '@/lib/accents'

// ───────────────────────────── Íconos ─────────────────────────────

export const ICONS: Record<IconKey, LucideIcon> = {
  Boxes, Box, Package, PackageCheck, PackageSearch, Warehouse, Forklift, Container, Store, ShoppingCart,
  ShoppingBag, Truck, Handshake, Receipt, ReceiptText, FileText, FileSpreadsheet, Calculator,
  BadgeDollarSign, CreditCard, Wallet, Landmark, Scale, Users, User, Building2, Factory, Database, Server,
  Cloud, Globe, Link, Plug, Webhook, RefreshCw, ArrowLeftRight, Workflow, Network, Waypoints, Layers,
  LayoutGrid, LayoutDashboard, ChartColumn, ChartLine, ChartPie, Tag, Tags, ClipboardList, ScanBarcode,
  Barcode, QrCode, MapPin, Mail, MessageCircle, Bell, Settings, Shield, Lock, Zap, Sparkles, Bot, Brain,
  Lightbulb, Target, Rocket, Flag, Calendar, Clock, Smartphone, Monitor, Printer, Cpu, Puzzle, BookOpen,
}

// ───────────────────────────── Tipos de nodo ─────────────────────────────

export type KindMeta = {
  label: string
  /** Descripción corta para la barra de herramientas / menú de creación. */
  hint: string
  icon: LucideIcon
  /** Tecla rápida para crear (sin modificadores). */
  shortcut: string
}

export const KIND_META: Record<NodeKind, KindMeta> = {
  system: { label: 'Sistema', hint: 'Un sistema o plataforma (ERP, ML, Tienda Nube…)', icon: Boxes, shortcut: 'S' },
  note: { label: 'Nota', hint: 'Idea, pregunta, problema, decisión o dato', icon: StickyNote, shortcut: 'N' },
  module: { label: 'Módulo', hint: 'Funcionalidad o módulo de un sistema', icon: Puzzle, shortcut: 'M' },
  actor: { label: 'Persona', hint: 'Persona, rol o área', icon: User, shortcut: 'P' },
  zone: { label: 'Zona', hint: 'Marco para agrupar (Hoy, Mañana, Fase 1…)', icon: Frame, shortcut: 'Z' },
  text: { label: 'Texto', hint: 'Título o texto libre', icon: Type, shortcut: 'T' },
}

/** Orden en que aparecen en la barra de herramientas y menús. */
export const KIND_ORDER: NodeKind[] = ['system', 'note', 'module', 'actor', 'zone', 'text']

// ───────────────────────────── Estados de sistema ─────────────────────────────

export type StatusMeta = { label: string; hint: string; accent: Accent; /** true = borde punteado */ dashed?: boolean }

export const STATUS_META: Record<SystemStatus, StatusMeta> = {
  actual: { label: 'En uso hoy', hint: 'Sistema que se usa actualmente', accent: 'sky' },
  reemplazar: { label: 'A reemplazar', hint: 'Se usa hoy, pero el nuevo ecosistema lo reemplaza', accent: 'rose', dashed: true },
  externo: { label: 'Plataforma externa', hint: 'De terceros: se integra, no se construye', accent: 'amber' },
  nuevo: { label: 'Propuesto', hint: 'Parte del ecosistema nuevo, todavía no empezó', accent: 'violet', dashed: true },
  construccion: { label: 'En construcción', hint: 'En desarrollo', accent: 'orange' },
  produccion: { label: 'En producción', hint: 'Nuevo sistema ya funcionando', accent: 'emerald' },
}

// ───────────────────────────── Variantes de nota ─────────────────────────────

export type VariantMeta = { label: string; icon: LucideIcon; emoji: string }

export const VARIANT_META: Record<NoteVariant, VariantMeta> = {
  idea: { label: 'Idea', icon: Lightbulb, emoji: '💡' },
  pregunta: { label: 'Pregunta', icon: CircleHelp, emoji: '❓' },
  problema: { label: 'Problema', icon: TriangleAlert, emoji: '⚠️' },
  decision: { label: 'Decisión', icon: CircleCheck, emoji: '✅' },
  dato: { label: 'Dato', icon: NotebookPen, emoji: '📝' },
}

// ───────────────────────────── Prioridades / texto ─────────────────────────────

export const PRIORITY_META: Record<Priority, { label: string; accent: Accent }> = {
  alta: { label: 'Alta', accent: 'rose' },
  media: { label: 'Media', accent: 'amber' },
  baja: { label: 'Baja', accent: 'slate' },
}

export const TEXT_SIZE_META: Record<TextSize, { label: string; px: number; weight: number }> = {
  sm: { label: 'Chico', px: 16, weight: 500 },
  md: { label: 'Mediano', px: 22, weight: 600 },
  lg: { label: 'Grande', px: 34, weight: 700 },
  xl: { label: 'Enorme', px: 52, weight: 800 },
}

// ───────────────────────────── Conexiones ─────────────────────────────

export type EdgeKindMeta = {
  label: string
  hint: string
  /** Acento por defecto si la arista no define uno. */
  accent: Accent
  /** stroke-dasharray ('' = sólida). */
  dash: string
  /** Partículas animadas recorriendo la línea. */
  animated: boolean
  /** Flecha en ambos extremos. */
  bidirectional: boolean
  /** Flecha en el destino. */
  arrow: boolean
}

export const EDGE_KIND_META: Record<EdgeKind, EdgeKindMeta> = {
  datos: { label: 'Flujo de datos', hint: 'Información que viaja de A a B (pedidos, stock, precios…)', accent: 'violet', dash: '', animated: true, bidirectional: false, arrow: true },
  sync: { label: 'Sincronización', hint: 'Sincronización en ambos sentidos', accent: 'cyan', dash: '', animated: true, bidirectional: true, arrow: true },
  reemplaza: { label: 'Reemplaza a', hint: 'A reemplaza a B', accent: 'rose', dash: '8 6', animated: false, bidirectional: false, arrow: true },
  depende: { label: 'Depende de', hint: 'A necesita a B para funcionar', accent: 'amber', dash: '2 6', animated: false, bidirectional: false, arrow: true },
  relacion: { label: 'Relación', hint: 'Relación general', accent: 'slate', dash: '', animated: false, bidirectional: false, arrow: false },
}

export const EDGE_KIND_ORDER: EdgeKind[] = ['datos', 'sync', 'reemplaza', 'depende', 'relacion']

export const EDGE_PATH_META: Record<EdgePath, { label: string }> = {
  curva: { label: 'Curva' },
  recta: { label: 'Recta' },
  escalon: { label: 'Escalonada' },
}
