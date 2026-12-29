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
  /** Con el que se presenta ante los clientes. Vacío: `name`. */
  publicName: string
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
  items: { productId: string; presentation: string; name: string; quantity: number | null; sku: string | null; variantId: number | null }[]
}

export interface PedixInbox {
  orders: PedixPendingOrder[]
  /** Mensajes de los últimos 7 días que no se pudieron leer. */
  unreadable: { id: number; receivedAt: Date; error: string | null }[]
  /** Cuentas que ya mandaron pedidos y no son de ningún vendedor. */
  accounts: string[]
}

/** Un mensaje de Pedix como llegó. `json`: entero, ya decodificado y con sangría. */
export interface PedixMessage {
  id: number
  eventType: string | null
  receivedAt: Date
  /** Por qué no se pudo leer. */
  error: string | null
  json: string
}

/** Qué hizo el gestor con un pedido de prueba. */
export type PedixSimulation = { message: string } & (
  | { result: "failed"; error: string }
  | {
      result: "created" | "updated" | "duplicate" | "outdated"
      gestor: { status: "imported" | "existing"; number: string; seller: string | null } | { status: "cancelled"; number: string | null; shipped: boolean } | { status: "unresolved"; problems: string[] } | { status: "dismissed" }
    }
)

/** A qué artículo corresponde un producto de una cuenta de Pedix. */
export interface PedixProductLink {
  establishmentId: string
  productId: string
  presentation: string
  name: string
  sku: string
  /** Variante del artículo a la que va esa presentación. */
  variantId: number | null
  sellerId: string | null
}

/** "dispatched" = la mercadería salió y está en camino. */
export type OrderStatus = "pending" | "confirmed" | "dispatched" | "delivered" | "cancelled"
export type DeliveryMethod = "delivery" | "pickup"
export type PaymentMethod = "bank_transfer" | "mercado_pago" | "credit_card" | "cash_on_delivery" | "other"

export interface OrderItem {
  sku: string
  /** Versión elegida del artículo: comparte su código y tiene su propio stock. */
  variantId: number | null
  name: string
  /** Nombre de la variante al venderla; vacío si no tiene. */
  variant: string
  price: number
  quantity: number
  /** Aclaraciones del renglón: opciones elegidas en Pedix ("Con funda"). */
  details?: string | null
  /** Bonificado: se entrega pero no se cobra; `price` conserva el de lista. */
  bonus: boolean
}

export interface Order {
  id: number
  number: string
  /** null: todavía no se sabe quién lo vendió. */
  sellerId: string | null
  /** Tienda de la que sale la mercadería. */
  storeId: string
  source: "manual" | "pedix"
  /** Número del pedido en Pedix, si vino de ahí. */
  externalRef: string | null
  /** El pedido en Pedix, para ver todo lo que mandó. Solo en los que llegaron de ahí. */
  externalUrl: string | null
  createdAt: Date
  customerName: string
  customerPhone: string
  /** Solo números. */
  customerDni: string | null
  customerEmail: string | null
  customerAddress: string | null
  deliveryMethod: DeliveryMethod
  paymentMethod: PaymentMethod
  status: OrderStatus
  /** Artículos más envío y ajuste de Pedix. */
  total: number
  /** Se suma al total. */
  shippingCost: number
  /** Envío sin cargo: `shippingCost` queda en 0 y se informa como bonificado. */
  shippingFree: boolean
  /** El total que informa Pedix; si no coincide con `total`, se avisa. */
  externalTotal: number | null
  /** Descuentos (negativo) y recargos que Pedix aplicó al pedido entero. */
  adjustment: number
  /** El medio de pago como lo nombra Pedix. */
  externalPaymentMethod: string | null
  /** Pagado es solo "PAID". */
  externalPaymentStatus: string | null
  /** Lo que ya se cobró por Pedix. */
  externalPaid: number
  /** Cuándo se canceló en Pedix. Si la mercadería ya había salido, acá sigue abierto. */
  externalCancelledAt: Date | null
  /** Lo que escribió el cliente. `notes` es solo del equipo. */
  deliveryNote: string | null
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

/** Cuotas y recargo que se ofrecen al generar un link de pago. */
/** Cuotas sin interés: ninguna, todas hasta `installments`, o solo esa cantidad. */
export type InterestFree = "none" | "upTo" | "only"

export interface PaymentPlan {
  id: number
  name: string
  /** Máximo: el cliente puede elegir menos. */
  installments: number
  surchargePercent: number
  interestFree: InterestFree
}

export type PaymentLinkStatus = "active" | "paid" | "refunded" | "cancelled" | "expired"

export interface PaymentLink {
  id: number
  /** Null: link suelto. */
  orderId: number | null
  orderNumber: string | null
  title: string
  /** Sin el recargo. */
  amount: number
  surchargePercent: number
  interestFree: InterestFree
  /** Lo que se cobra. */
  total: number
  installments: number
  url: string
  /** Hecho con las credenciales de prueba: no cobra de verdad. */
  test: boolean
  status: PaymentLinkStatus
  expiresAt: Date | null
  paymentId: string | null
  paidAt: Date | null
  /** Cuotas que eligió el cliente. */
  paidInstallments: number | null
  createdBy: string
  createdAt: Date
}

/** Lo que ve el cliente al volver de pagar. */
export interface PaymentReturn {
  title: string
  total: number
  test: boolean
  status: PaymentLinkStatus | "processing"
  /** Para reintentar, si todavía se puede pagar. */
  url: string | null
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
  items: {
    sku: string
    /** null: el artículo solo, o lo que no se repartió entre sus variantes. */
    variantId: number | null
    name: string
    /** Nombre de la variante; vacío si no tiene. */
    variant: string
    quantity: number
  }[]
}

export interface Movement {
  id: number
  createdAt: Date
  userId: string | null
  storeId: string
  sku: string
  variantId: number | null
  /** Con signo: lo que entró (+) o salió (−). */
  quantity: number
  /** Físico que quedó (de esa variante) después del movimiento. */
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
  /** Versiones que se eligen al vender (con esquineros, otra tela). Comparten el código. */
  variants: ProductVariant[]
  /** El total: el de sus variantes más lo que no se repartió entre ellas. */
  stock: StoreStock[]
}

export interface ProductVariant {
  id: number
  name: string
  /** Precio propio (una con detalles, más barata). null: el del artículo, o no se tiene permiso para verlo. */
  price: number | null
  /** Desactivada no se ofrece en pedidos nuevos. */
  active: boolean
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
export type Module = "orders" | "fulfillment" | "cancel" | "payments" | "stock" | "prices" | "documents" | "sellers" | "reports"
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
  /** Solo ve los pedidos de este vendedor; null, los de todos. Al administrador no se le aplica. */
  sellerId: string | null
  /** Con un vendedor asignado: también ve los pedidos sin vendedor. */
  seesUnassigned: boolean
  /** Tutoriales: secciones ya recorridas y si pidió no verlos más. */
  tours: { off: boolean; seen: string[] }
  /** Al cargar un pedido, repetir un artículo agrega otro renglón en vez de sumar cantidad. */
  separateLines: boolean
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
