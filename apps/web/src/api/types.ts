// Forma de los datos que consume la UI. Es el contrato con el backend (ver docs/api-contract.md):
// mismos nombres en inglés que apps/api. Los textos que ve el usuario salen de src/data/labels.json.

export type Connection = "ok" | "error"

export interface Seller {
  id: string
  name: string
  zone: string
  connection: Connection
  /** Minutos desde la última lectura buena de la tienda. */
  minutesSinceRead: number
  contactName: string
  phone: string
  /** Color del vendedor en gráficos y avatares: --series-{series}. */
  series: number
  storeUrl: string
  adminUrl: string
}

export type OrderStatus = "pending" | "confirmed" | "delivered" | "cancelled"
export type DeliveryMethod = "delivery" | "pickup"
export type PaymentMethod = "bank_transfer" | "mercado_pago" | "credit_card" | "cash_on_delivery"

export interface OrderItem {
  sku: string
  name: string
  price: number
  quantity: number
}

export interface Order {
  number: string
  sellerId: string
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
  notes?: string | null
  /** Día de entrega acordado (AAAA-MM-DD) y franja horaria; los carga el equipo. */
  deliveryDate?: string | null
  deliverySlot?: string | null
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

export interface Product {
  sku: string
  name: string
  price: number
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

export type Role = "admin" | "operations" | "readonly"

export interface User {
  id: string
  name: string
  email: string
  role: Role
  lastSeenMinutes: number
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
