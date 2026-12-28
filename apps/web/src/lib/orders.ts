// Acciones sobre pedidos. Todas guardan en la API y refrescan los datos; si fallan, tiran `ApiError` con un
// `message` para mostrar.
import { mutate, type Order, type OrderStatus } from "@/api"

/** Lo que se puede cambiar de un pedido. `items` y `storeId`, solo antes de que salga la mercadería. */
export type OrderPatch = Partial<Pick<Order,
  "sellerId" | "storeId" | "customerName" | "customerPhone" | "customerDni" | "customerEmail" | "customerAddress" | "deliveryMethod" | "paymentMethod"
  | "deliveryDate" | "deliverySlot" | "notes" | "deliveryNote" | "shippingCost" | "shippingFree" | "claimedBy" | "items">>

/** `itemsBefore`: los renglones que había al abrir el formulario. Si otro los cambió, la API responde 409 y no los pisa. */
export type OrderEdit = OrderPatch & { itemsBefore?: Order["items"] }

export type NewOrder = Pick<Order,
  "sellerId" | "customerName" | "customerPhone" | "customerAddress" | "deliveryMethod" | "paymentMethod" | "items">
  & Partial<Pick<Order, "storeId" | "customerDni" | "customerEmail" | "deliveryDate" | "deliverySlot" | "notes" | "deliveryNote" | "shippingCost" | "shippingFree">>
  & { requestId: string }

/** Los que creó esta pestaña: de esos no se avisa (components/layout/order-alerts.tsx). */
const own = new Set<string>()
export const markOwnOrder = (number: string) => void own.add(number)
export const isOwnOrder = (number: string) => own.has(number)

export async function createOrder(order: NewOrder) {
  const created = await mutate<Order>("POST", "/orders", order)
  markOwnOrder(created.number)
  return created
}
export const updateOrder = (id: number, patch: OrderEdit) => mutate<Order>("PATCH", `/orders/${id}`, patch)
/** Pasar a "dispatched" o "delivered" descuenta el stock físico; cancelar lo libera o lo devuelve. */
export const setOrderStatus = (id: number, status: OrderStatus) => mutate<Order>("POST", `/orders/${id}/status`, { status })
export const issueRemito = (id: number) => mutate<Order>("POST", `/orders/${id}/remito`)
