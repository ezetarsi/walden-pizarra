/**
 * Nombres en castellano y palabras clave para buscar íconos en el IconPicker
 * ("deposito", "factura", "envio", "carrito", "mercado"…). La búsqueda ignora
 * mayúsculas y tildes.
 */
import { ICON_KEYS, type IconKey } from '@shared/types'

export const ICON_ES: Record<IconKey, { label: string; keywords: string }> = {
  Boxes: { label: 'Cajas', keywords: 'productos stock inventario articulos mercaderia sistema erp' },
  Box: { label: 'Caja', keywords: 'producto paquete articulo stock' },
  Package: { label: 'Paquete', keywords: 'producto pedido envio bulto stock mercaderia' },
  PackageCheck: { label: 'Pedido listo', keywords: 'pedido preparado despacho entregado armado picking envio' },
  PackageSearch: { label: 'Buscar producto', keywords: 'producto inventario catalogo consulta stock' },
  Warehouse: { label: 'Depósito', keywords: 'deposito almacen galpon stock wms logistica inventario' },
  Forklift: { label: 'Autoelevador', keywords: 'deposito carga logistica wms almacen movimiento' },
  Container: { label: 'Contenedor', keywords: 'importacion deposito logistica comercio exterior' },
  Store: { label: 'Tienda', keywords: 'tienda nube local sucursal ecommerce mercado libre venta online shop' },
  ShoppingCart: { label: 'Carrito', keywords: 'carrito compra pedido venta ecommerce mercado libre checkout mayorista' },
  ShoppingBag: { label: 'Bolsa de compras', keywords: 'compra venta tienda mercado libre ecommerce minorista' },
  Truck: { label: 'Envío', keywords: 'envio camion logistica flete entrega despacho reparto transporte mercado envios' },
  Handshake: { label: 'Acuerdo', keywords: 'cliente mayorista socio proveedor trato comercial b2b' },
  Receipt: { label: 'Comprobante', keywords: 'factura comprobante recibo ticket afip arca pago' },
  ReceiptText: { label: 'Factura', keywords: 'factura electronica comprobante afip arca remito nota credito' },
  FileText: { label: 'Documento', keywords: 'documento archivo remito factura contrato texto' },
  FileSpreadsheet: { label: 'Planilla', keywords: 'excel planilla hoja calculo reporte lista precios csv' },
  Calculator: { label: 'Calculadora', keywords: 'calculo costo contabilidad precio margen' },
  BadgeDollarSign: { label: 'Precio', keywords: 'precio dinero venta cobro pesos dolar lista precios' },
  CreditCard: { label: 'Tarjeta', keywords: 'tarjeta pago cobro mercado pago cobranza' },
  Wallet: { label: 'Billetera', keywords: 'billetera pago caja cobro mercado pago cuenta corriente' },
  Landmark: { label: 'Banco', keywords: 'banco afip arca gobierno finanzas institucion' },
  Scale: { label: 'Balanza', keywords: 'balanza peso legal impuestos equilibrio' },
  Users: { label: 'Personas', keywords: 'usuarios clientes equipo personas mayoristas vendedores' },
  User: { label: 'Persona', keywords: 'usuario persona cliente vendedor contacto' },
  Building2: { label: 'Empresa', keywords: 'empresa oficina edificio sucursal compania' },
  Factory: { label: 'Fábrica', keywords: 'fabrica produccion proveedor planta manufactura' },
  Database: { label: 'Base de datos', keywords: 'base datos erp informacion registro' },
  Server: { label: 'Servidor', keywords: 'servidor erp backend api infraestructura sistema' },
  Cloud: { label: 'Nube', keywords: 'nube cloud saas tienda nube online hosting' },
  Globe: { label: 'Web', keywords: 'web internet sitio online mercado mundo pagina' },
  Link: { label: 'Enlace', keywords: 'link enlace integracion vinculo url' },
  Plug: { label: 'Conector', keywords: 'integracion conector api plugin enchufe' },
  Webhook: { label: 'Webhook', keywords: 'webhook api integracion notificacion evento' },
  RefreshCw: { label: 'Sincronizar', keywords: 'sincronizacion sync actualizar refrescar' },
  ArrowLeftRight: { label: 'Intercambio', keywords: 'intercambio sincronizacion ida vuelta bidireccional' },
  Workflow: { label: 'Flujo', keywords: 'flujo proceso circuito automatizacion workflow' },
  Network: { label: 'Red', keywords: 'red integracion ecosistema arquitectura' },
  Waypoints: { label: 'Conexiones', keywords: 'conexiones rutas integraciones puntos' },
  Layers: { label: 'Capas', keywords: 'capas modulos plataforma niveles' },
  LayoutGrid: { label: 'Catálogo', keywords: 'catalogo grilla productos galeria mayorista' },
  LayoutDashboard: { label: 'Tablero', keywords: 'tablero dashboard panel reportes control' },
  ChartColumn: { label: 'Gráfico de barras', keywords: 'reporte grafico ventas estadisticas metricas indicadores' },
  ChartLine: { label: 'Gráfico de líneas', keywords: 'reporte grafico evolucion tendencia metricas indicadores' },
  ChartPie: { label: 'Gráfico de torta', keywords: 'reporte grafico torta distribucion estadisticas' },
  Tag: { label: 'Etiqueta', keywords: 'etiqueta precio oferta sku promocion' },
  Tags: { label: 'Etiquetas', keywords: 'etiquetas precios ofertas categorias sku' },
  ClipboardList: { label: 'Lista', keywords: 'lista pedido tareas checklist picking orden relevamiento' },
  ScanBarcode: { label: 'Escanear', keywords: 'codigo barras escaneo sku picking lector' },
  Barcode: { label: 'Código de barras', keywords: 'codigo barras sku ean etiqueta' },
  QrCode: { label: 'Código QR', keywords: 'qr codigo escaneo etiqueta' },
  MapPin: { label: 'Ubicación', keywords: 'ubicacion direccion sucursal mapa posicion deposito' },
  Mail: { label: 'Correo', keywords: 'mail correo email notificacion' },
  MessageCircle: { label: 'Mensaje', keywords: 'mensaje chat whatsapp consulta preguntas mercado libre' },
  Bell: { label: 'Aviso', keywords: 'notificacion alerta aviso campana' },
  Settings: { label: 'Configuración', keywords: 'configuracion ajustes sistema parametros' },
  Shield: { label: 'Seguridad', keywords: 'seguridad permisos proteccion roles' },
  Lock: { label: 'Candado', keywords: 'seguridad clave acceso contrasena' },
  Zap: { label: 'Rayo', keywords: 'rapido automatico energia instantaneo' },
  Sparkles: { label: 'Brillos', keywords: 'nuevo ia magia mejora destacado' },
  Bot: { label: 'Bot', keywords: 'bot ia automatizacion chatbot robot asistente' },
  Brain: { label: 'Cerebro', keywords: 'ia inteligencia idea conocimiento' },
  Lightbulb: { label: 'Idea', keywords: 'idea propuesta ocurrencia' },
  Target: { label: 'Objetivo', keywords: 'objetivo meta foco' },
  Rocket: { label: 'Lanzamiento', keywords: 'lanzamiento inicio despegue salida produccion' },
  Flag: { label: 'Hito', keywords: 'hito meta bandera entrega' },
  Calendar: { label: 'Calendario', keywords: 'fecha calendario plazo agenda' },
  Clock: { label: 'Reloj', keywords: 'tiempo hora plazo demora horario' },
  Smartphone: { label: 'Celular', keywords: 'celular app movil telefono' },
  Monitor: { label: 'Pantalla', keywords: 'pantalla pc escritorio sistema computadora' },
  Printer: { label: 'Impresora', keywords: 'impresora etiqueta imprimir remito' },
  Cpu: { label: 'Procesador', keywords: 'procesamiento tecnologia hardware' },
  Puzzle: { label: 'Pieza', keywords: 'modulo pieza integracion plugin rompecabezas' },
  BookOpen: { label: 'Manual', keywords: 'manual catalogo documentacion guia libro' },
}

/** Minúsculas y sin tildes. */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const INDEX: Array<{ key: IconKey; tokens: string[] }> = ICON_KEYS.map((key) => ({
  key,
  tokens: normalize(`${splitCamel(key)} ${ICON_ES[key].label} ${ICON_ES[key].keywords}`).split(/[^a-z0-9]+/).filter(Boolean),
}))

/** "ShoppingCart" → "Shopping Cart" (para buscar también por el nombre en inglés). */
function splitCamel(s: string): string {
  return `${s} ${s.replace(/([a-z0-9])([A-Z])/g, '$1 $2')}`
}

/**
 * Íconos donde cada palabra de la búsqueda es el comienzo de alguna palabra clave
 * ("fact" → factura; no encuentra "manufactura"). Primero los que empiezan por su nombre.
 */
export function searchIcons(query: string): IconKey[] {
  const words = normalize(query).split(/[^a-z0-9]+/).filter(Boolean)
  if (!words.length) return [...ICON_KEYS]
  const hits = INDEX.filter(({ tokens }) => words.every((w) => tokens.some((t) => t.startsWith(w))))
  const first = words[0] ?? ''
  const score = (k: IconKey) => (normalize(ICON_ES[k].label).startsWith(first) ? 0 : 1)
  return hits.map((h) => h.key).sort((a, b) => score(a) - score(b))
}
