// Filtrado y orden de pedidos, compartido por la tabla y las tarjetas del teléfono, y cómo se guardan los cambios.
import { useState } from "react"
import type { Order, OrderStatus } from "@/api/types"
import { daysAgo } from "@/lib/format"
import { PERIOD_DAYS, waitMinutes, type Period } from "@/lib/metrics"
import { sellerIdOf } from "@/lib/no-seller"
import { isOpen, OPEN_STATUSES } from "./order-rules"

/** open = por confirmar, confirmados y en camino; shortage = los que no se pueden cumplir con el stock de su tienda. */
export type StatusFilter = "all" | "open" | "shortage" | OrderStatus
export type OrderSort = "recent" | "oldest" | "wait"

export interface OrderFilters {
  period: Period
  sellerId: string
  status: StatusFilter
  query: string
  /** Ids de los pedidos con faltante. */
  short: Set<number>
}

export const ALL = "all"
/** Qué se ve del pedido abierto: el detalle, el remito, un link de pago nuevo o lo que mandó Pedix (`?ver=`). Editar es una página aparte. */
export const ORDER_MODES = ["ver", "remito", "cobro", "json"] as const
export type OrderMode = (typeof ORDER_MODES)[number]
export const orderLink = (number: string) => `/pedidos?pedido=${encodeURIComponent(number)}`
export const editLink = (id: number) => `/pedidos/${id}/editar`
export const newOrderLink = "/pedidos/nuevo"
export const linkProductsLink = "/pedidos/vincular"

/** Lo que la lista recupera al volver atrás (de editar un pedido, por ejemplo). Se pierde al recargar. */
export const listMemory: {
  view?: { period: Period; sellerId: string; status: StatusFilter; query: string; sort: OrderSort }
  /** El pedido recién guardado, hasta que llegue la relectura. */
  saved?: { order: Order; readWith: Order[] }
} = {}
export const STATUSES: OrderStatus[] = ["pending", "confirmed", "dispatched", "delivered", "cancelled"]
export const STATUS_FILTERS: StatusFilter[] = ["open", "shortage", ...STATUSES, ALL]

/** Lo que falta hacer se ve entero, sin importar de cuándo es; el período recorta solo lo terminado. */
export const usesPeriod = (status: StatusFilter) => !["open", "shortage", ...OPEN_STATUSES].includes(status)

export function filterOrders(orders: Order[], { period, sellerId, status, query, short }: OrderFilters) {
  const [from, to] = PERIOD_DAYS[period]
  const q = query.trim().toLowerCase()
  // Buscar un cliente o un número desde la vista de siempre encuentra también lo ya entregado.
  const everywhere = q !== "" && status === "open"
  return orders.filter(o => {
    if (sellerId !== ALL && sellerIdOf(o) !== sellerId) return false
    if (!everywhere) {
      if (status === "open" ? !isOpen(o) : status === "shortage" ? !short.has(o.id) : status !== ALL && o.status !== status) return false
      const days = daysAgo(o.createdAt)
      if (usesPeriod(status) && (days < from || days >= to)) return false
    }
    if (!q) return true
    return (
      o.number.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.items.some(i => `${i.name} ${i.variant}`.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q))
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

/** Dedo: botones y campos de 44 px en el teléfono, para las pantallas de pedidos. */
export const TOUCH =
  "max-md:[&_[data-slot=button]]:min-h-11 max-md:[&_[data-slot=button]]:min-w-11 max-md:[&_[data-slot=input]]:h-11 max-md:[&_[data-slot=select-trigger]]:h-11 max-md:[&_[data-slot=toggle-group-item]]:h-11"

/** Guarda de a una cosa: `saving` deshabilita los botones. Si falla devuelve undefined y deja el motivo en `error`,
 *  para mostrarlo con `FormError`: los avisos flotantes quedan detrás de un diálogo. */
export function useSave() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const save = async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
    setSaving(true)
    setError("")
    try {
      return await action()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      // El botón siguiente aparece en el mismo lugar: un doble toque no tiene que avanzar dos pasos.
      setTimeout(() => setSaving(false), 400)
    }
  }
  return { saving, error, save }
}
