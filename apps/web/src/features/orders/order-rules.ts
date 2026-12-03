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

/** La primera tienda que cubre todo el pedido. */
export const coveringStore = (storeIds: string[], items: Pick<OrderItem, "sku" | "quantity">[], available: (sku: string, storeId: string) => number) =>
  storeIds.find(id => items.every(i => available(i.sku, id) >= i.quantity))

/** Teléfono para guardar: solo números y con código de país. null si no se entiende. */
export function normalizePhone(text: string): string | null {
  const digits = text.replace(/\D/g, "").replace(/^0+/, "")
  if (digits.length === 10) return `549${digits}` // 351 555 0142
  return digits.length >= 11 && digits.length <= 15 && (digits.startsWith("54") || text.trim().startsWith("+")) ? digits : null
}
