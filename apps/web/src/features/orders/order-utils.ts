// Filtrado y orden de pedidos, compartido por la tabla y las tarjetas del teléfono.
import type { Order, OrderStatus } from "@/api/types"
import { daysAgo } from "@/lib/format"
import { PERIOD_DAYS, waitMinutes, type Period } from "@/lib/metrics"

export type StatusFilter = "all" | OrderStatus
export type OrderSort = "recent" | "oldest" | "wait"

export interface OrderFilters {
  period: Period
  sellerId: string
  status: StatusFilter
  query: string
}

export const ALL = "all"
export const STATUSES: OrderStatus[] = ["pending", "confirmed", "delivered", "cancelled"]

export function filterOrders(orders: Order[], { period, sellerId, status, query }: OrderFilters) {
  const [from, to] = PERIOD_DAYS[period]
  const q = query.trim().toLowerCase()
  return orders.filter(o => {
    const days = daysAgo(o.createdAt)
    if (days < from || days >= to) return false
    if (sellerId !== ALL && o.sellerId !== sellerId) return false
    if (status !== ALL && o.status !== status) return false
    if (!q) return true
    return (
      o.number.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.items.some(i => i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q))
    )
  })
}

/** Valor que ordena "Mayor espera": los por confirmar primero, el que más espera arriba. */
export const waitSortValue = (o: Order) => (o.status === "pending" ? waitMinutes(o) : -1)

export function sortOrders(orders: Order[], sort: OrderSort) {
  const list = [...orders]
  const byDate = (a: Order, b: Order) => b.createdAt.getTime() - a.createdAt.getTime()
  if (sort === "oldest") return list.sort((a, b) => -byDate(a, b))
  if (sort === "wait") return list.sort((a, b) => waitSortValue(b) - waitSortValue(a) || byDate(a, b))
  return list.sort(byDate)
}
