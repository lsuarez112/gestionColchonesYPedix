// Forma de los datos que consume la UI. Es el contrato con el backend (ver docs/api-contract.md):
// mismos nombres en inglés que apps/api. Los textos que ve el usuario salen de src/data/labels.json.

export type Connection = "ok" | "error"

/** Lugar físico con su propio stock. */
export interface Store {
  id: string
  name: string
  address: string
  active: boolean
}

export interface Seller {
  id: string
  name: string
  zone: string
  connection: Connection
  /** Minutos desde la última lectura buena de la tienda. */
  minutesSinceRead: number
  contactName: string
  phone: string
  /** Color del vendedor en gráficos y avatares: --series-{series}, salvo que tenga uno propio. */
  series: number
  /** Color propio ("#rrggbb"), el mismo en claro y oscuro. */
  color: string | null
  storeUrl: string
  adminUrl: string
  /** Tiendas de las que descuenta stock; la primera es la preferida. */
  storeIds: string[]
  /** Cuenta de Pedix: los pedidos que llegan con este identificador son suyos. */
  pedixEstablishmentId: string | null
  /** Desactivado no recibe pedidos nuevos; su historial queda. */
  active: boolean
}

/** Pedido que llegó de Pedix y todavía no se pudo pasar al gestor. */
export interface PedixPendingOrder {
  id: number
  pedixOrderId: string
  establishmentId: string
  /** null: ningún vendedor tiene esa cuenta. */
  sellerId: string | null
  customerName: string | null
  total: number | null
  createdAt: Date
  /** Motivos, ya redactados. */
  problems: string[]
  items: { productId: string; presentation: string; name: string; quantity: number | null; sku: string | null }[]
}

export interface PedixInbox {
  orders: PedixPendingOrder[]
  /** Mensajes de los últimos 7 días que no se pudieron leer. */
  unreadable: { id: number; receivedAt: Date; error: string | null }[]
}

/** A qué artículo corresponde un producto de una cuenta de Pedix. */
export interface PedixProductLink {
  establishmentId: string
  productId: string
  presentation: string
  name: string
  sku: string
  sellerId: string | null
}

/** "dispatched" = la mercadería salió y está en camino. */
export type OrderStatus = "pending" | "confirmed" | "dispatched" | "delivered" | "cancelled"
export type DeliveryMethod = "delivery" | "pickup"
export type PaymentMethod = "bank_transfer" | "mercado_pago" | "credit_card" | "cash_on_delivery"

export interface OrderItem {
  sku: string
  name: string
  price: number
  quantity: number
}

export interface Order {
  id: number
  number: string
  sellerId: string
  /** Tienda de la que sale la mercadería. */
  storeId: string
  source: "manual" | "pedix"
  /** Número del pedido en Pedix, si vino de ahí. */
  externalRef: string | null
  createdAt: Date
  customerName: string
  customerPhone: string
  customerAddress: string | null
  deliveryMethod: DeliveryMethod
  paymentMethod: PaymentMethod
  status: OrderStatus
  total: number
  items: OrderItem[]
  /** Usuario que lo está siguiendo ("Lo tomo"). */
  claimedBy: string | null
  /** Observación interna del equipo (no la ve el cliente ni el vendedor). */
  notes: string | null
  /** Día de entrega acordado (AAAA-MM-DD) y franja horaria; los carga el equipo. */
  deliveryDate: string | null
  deliverySlot: string | null
  /** La mercadería ya salió de la tienda: el físico ya bajó. */
  stockOut: boolean
  remito: { number: string; issuedAt: Date } | null
}

export type DocumentType = "entry" | "exit" | "count" | "transfer"
export type DocumentStatus = "pending" | "in_transit" | "done" | "cancelled"

export interface StockDocument {
  id: number
  /** "TRA-0001" */
  number: string
  type: DocumentType
  status: DocumentStatus
  fromStoreId: string | null
  toStoreId: string | null
  /** Pedido que motivó el traslado. */
  orderId: number | null
  notes: string | null
  createdBy: string
  createdAt: Date
  items: { sku: string; name: string; quantity: number }[]
}

export interface Movement {
  id: number
  createdAt: Date
  userId: string | null
  storeId: string
  sku: string
  /** Con signo: lo que entró (+) o salió (−). */
  quantity: number
  /** Físico que quedó después del movimiento. */
  balance: number
  documentId: number | null
  orderId: number | null
}

export type FieldId =
  | "price" | "salePrice" | "availability" | "missingProduct"
  | "name" | "category" | "variants" | "mainImage" | "description"

export interface AlertField {
  field: FieldId
  master: string
  seller: string
  /** Diferencia de precio en %, para aplicar la tolerancia. */
  pricePct?: number
  ignored?: boolean
  /** Días que faltan para volver a alertar. */
  snoozedDays?: number
}

export interface Alert {
  sellerId: string
  sku: string
  productName: string
  detectedHoursAgo: number
  notified: { minutesAgo: number; by: string } | null
  claimedBy: string | null
  reopened: boolean
  resolved?: boolean
  fields: AlertField[]
}

export interface StoreStock {
  storeId: string
  /** Unidades que hay en la tienda. */
  onHand: number
  /** Unidades comprometidas en pedidos sin salir y traslados pendientes. */
  reserved: number
}

export interface Product {
  sku: string
  name: string
  /** null: el usuario no tiene permiso para ver precios. */
  price: number | null
  /** Código de barras de fábrica. */
  barcode: string | null
  /** Mínimo por tienda antes de avisar. */
  minStock: number
  active: boolean
  description: string
  categoryId: number | null
  /** Ids de sus fotos (hasta 3); la primera es la portada. */
  photos: string[]
  stock: StoreStock[]
}

export interface Category {
  id: number
  name: string
}

/** 1 = precio y stock, 2 = nombre y categoría, 3 = imagen y descripción. */
export type FieldGroup = 1 | 2 | 3

export interface ComparedField {
  id: FieldId
  label: string
  description: string
  group: FieldGroup
}

export interface Catalog {
  products: Product[]
  fields: ComparedField[]
  groups: Record<FieldGroup, string>
}

export type Role = "admin" | "operations"
export type UserStatus = "pending" | "active" | "disabled"

/** Módulos con permiso propio (lib/permissions.ts). */
export type Module = "orders" | "stock" | "prices" | "documents" | "sellers" | "reports"
export type Level = "none" | "view" | "edit"
export type Permissions = Partial<Record<Module, Level>>

export interface User {
  id: string
  name: string
  email: string
  role: Role
  status: UserStatus
  /** Al administrador no se le aplica. */
  permissions: Permissions
  lastSeenAt: Date | null
  createdAt: Date
}

export interface Settings {
  fields: Record<FieldId, boolean>
  priceTolerancePct: number
  rereadEveryMinutes: number
  priceSource: string
  snoozeDays: number
  offlineAfterHours: number
  waitThresholdHours: number
  notifyPendingOrders: boolean
  notifyOffline: boolean
  channel: string
  recipient: string
  emailDigest: boolean
  email: string
  /** Placeholders: {contact} {seller} {differences} */
  alertTemplate: string
  /** Placeholders: {contact} {seller} {order} {customer} {total} {wait} */
  orderTemplate: string
}

export interface ActivityEntry {
  minutesAgo: number
  /** Id de usuario o "system". */
  by: string
  text: string
  sellerId: string | null
}

export interface Account {
  users: User[]
  roles: { id: Role; name: string; description: string }[]
  settings: Settings
  activity: ActivityEntry[]
}
