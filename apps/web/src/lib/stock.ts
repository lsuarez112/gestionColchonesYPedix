// Reglas de stock compartidas y acciones sobre documentos.
import { itemLabel, lineKey, sumByKey } from "@/features/orders/order-rules"
import { stockOf } from "./stock-levels"
import { mutate, type DocumentStatus, type DocumentType, type Order, type Product, type StockDocument } from "@/api"

export { stockOf, variantChoices, type VariantChoice } from "./stock-levels"

const indexes = new WeakMap<Product[], Map<string, Product>>()
/** Artículo por SKU: el índice se arma una vez por lectura de datos. */
function bySku(products: Product[], sku: string) {
  let index = indexes.get(products)
  if (!index) indexes.set(products, (index = new Map(products.map(p => [p.sku, p]))))
  return index.get(sku)
}

/** Unidades que faltan en la tienda de un pedido para cumplirlo (lo disponible ya descuenta lo reservado, incluido este pedido). */
export function shortages(order: Order, products: Product[]) {
  if (order.stockOut || order.status === "cancelled") return []
  // El mismo artículo puede ir en dos renglones (uno bonificado): falta lo que no alcanza para los dos juntos.
  return sumByKey(order.items).flatMap(item => {
    const { sku, variantId, quantity } = item
    const product = bySku(products, sku)
    const missing = product ? Math.min(quantity, -stockOf(product, order.storeId, variantId).available) : quantity
    return missing > 0 ? [{ key: lineKey(item), sku, variantId, name: itemLabel(item), missing }] : []
  })
}

export interface NewDocument {
  requestId: string
  type: DocumentType
  fromStoreId?: string
  toStoreId?: string
  /** Pedido que motiva el traslado. */
  orderId?: number
  notes?: string
  /** En un conteo, `quantity` es lo contado. */
  items: { sku: string; variantId?: number | null; quantity: number }[]
}

export const createDocument = (doc: NewDocument) => mutate<StockDocument>("POST", "/documents", doc)
export const setDocumentStatus = (id: number, status: Exclude<DocumentStatus, "pending">) =>
  mutate<StockDocument>("POST", `/documents/${id}/status`, { status })
