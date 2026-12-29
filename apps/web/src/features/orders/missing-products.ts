// Productos de Pedix que ningún artículo del gestor tiene: se vinculan una vez por cuenta, aunque estén en varios pedidos.
import type { PedixPendingOrder } from "@/api/types"

export interface MissingProduct {
  key: string
  establishmentId: string
  sellerId: string | null
  productId: string
  presentation: string
  name: string
  /** Unidades entre todos los pedidos que lo esperan. */
  quantity: number
  /** Números de esos pedidos, en Pedix. */
  orders: string[]
}

export function missingProducts(pending: PedixPendingOrder[]): MissingProduct[] {
  const found = new Map<string, MissingProduct>()
  for (const { establishmentId, sellerId, pedixOrderId, items } of pending) {
    for (const { productId, presentation, name, quantity, sku } of items) {
      if (sku) continue
      const key = JSON.stringify([establishmentId, productId, presentation])
      const product = found.get(key) ?? { key, establishmentId, sellerId, productId, presentation, name, quantity: 0, orders: [] }
      product.quantity += quantity ?? 0
      if (!product.orders.includes(pedixOrderId)) product.orders.push(pedixOrderId)
      found.set(key, product)
    }
  }
  return [...found.values()]
}
