// Reglas de los pedidos, sin dependencias (docs/api-contract.md, Pedidos).
import type { Order, OrderItem, OrderStatus } from "@/api/types"

export const OPEN_STATUSES: OrderStatus[] = ["pending", "confirmed", "dispatched"]
export const isOpen = (order: Pick<Order, "status">) => OPEN_STATUSES.includes(order.status)

/** El paso que sigue; null si el pedido ya terminó. El retiro en el local no pasa por "En camino". */
export function nextStatus({ status, deliveryMethod }: Pick<Order, "status" | "deliveryMethod">): OrderStatus | null {
  if (status === "pending") return "confirmed"
  if (status === "confirmed") return deliveryMethod === "pickup" ? "delivered" : "dispatched"
  return status === "dispatched" ? "delivered" : null
}

/** Artículo y variante: el stock va por esta clave. En un pedido puede repetirse en varios renglones (uno bonificado). */
export const lineKey = (item: { sku: string; variantId?: number | null }) => `${item.sku} ${item.variantId ?? ""}`

/** Lo que se cobra de un renglón: lo bonificado, nada. */
export const lineTotal = (item: Pick<OrderItem, "price" | "quantity" | "bonus">) => (item.bonus ? 0 : item.price * item.quantity)

/** Un renglón por artículo y variante, con las cantidades sumadas. */
export function sumByKey<T extends { sku: string; variantId?: number | null; quantity: number }>(items: T[]): T[] {
  const total = new Map<string, T>()
  for (const i of items) total.set(lineKey(i), { ...i, quantity: (total.get(lineKey(i))?.quantity ?? 0) + i.quantity })
  return [...total.values()]
}

/** "Colchón 140 · Con esquineros" */
export const itemLabel = (item: Pick<OrderItem, "name" | "variant">) => (item.variant ? `${item.name} · ${item.variant}` : item.name)

/** Unidades por artículo, sin distinguir variantes: en la etiqueta todas llevan el mismo código. */
export function unitsBySku(items: Pick<OrderItem, "sku" | "quantity">[]) {
  const total = new Map<string, number>()
  for (const i of items) total.set(i.sku, (total.get(i.sku) ?? 0) + i.quantity)
  return [...total].map(([sku, quantity]) => ({ sku, quantity }))
}

/** La primera tienda que cubre todo el pedido. */
export const coveringStore = <T extends { quantity: number }>(storeIds: string[], items: T[], available: (item: T, storeId: string) => number) =>
  storeIds.find(id => items.every(i => available(i, id) >= i.quantity))

/** DNI para guardar, sin puntos: 7 u 8 números. "" si no se cargó, null si no se entiende. */
export function normalizeDni(text: string): string | null {
  const digits = text.replace(/[.\s]/g, "")
  return /^(\d{7,8})?$/.test(digits) ? digits : null
}

/** Teléfono para guardar: solo números y con código de país. null si no se entiende. */
export function normalizePhone(text: string): string | null {
  const digits = text.replace(/\D/g, "").replace(/^0+/, "")
  if (digits.length === 10) return `549${digits}` // 351 555 0142
  return digits.length >= 11 && digits.length <= 15 && (digits.startsWith("54") || text.trim().startsWith("+")) ? digits : null
}
