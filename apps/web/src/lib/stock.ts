// Reglas de stock compartidas y acciones sobre documentos.
import { mutate, type DocumentStatus, type DocumentType, type Order, type Product, type StockDocument } from "@/api"

const EMPTY = { onHand: 0, reserved: 0 }
/** Físico, reservado y disponible de un artículo en una tienda, o en todas con null. */
export function stockOf(product: Product, storeId: string | null) {
  const rows = product.stock.filter(s => !storeId || s.storeId === storeId)
  const { onHand, reserved } = rows.reduce((a, s) => ({ onHand: a.onHand + s.onHand, reserved: a.reserved + s.reserved }), EMPTY)
  return { onHand, reserved, available: onHand - reserved }
}

/** Unidades que faltan en la tienda de un pedido para cumplirlo (lo disponible ya descuenta lo reservado, incluido este pedido). */
export function shortages(order: Order, products: Product[]) {
  if (order.stockOut || order.status === "cancelled") return []
  return order.items.flatMap(item => {
    const product = products.find(p => p.sku === item.sku)
    const missing = product ? Math.min(item.quantity, -stockOf(product, order.storeId).available) : item.quantity
    return missing > 0 ? [{ sku: item.sku, name: item.name, missing }] : []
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
  items: { sku: string; quantity: number }[]
}

export const createDocument = (doc: NewDocument) => mutate<StockDocument>("POST", "/documents", doc)
export const setDocumentStatus = (id: number, status: Exclude<DocumentStatus, "pending">) =>
  mutate<StockDocument>("POST", `/documents/${id}/status`, { status })
