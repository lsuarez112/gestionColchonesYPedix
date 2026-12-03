// Cálculos del dashboard de Hoy. Sin JSX: todo sale de los datos y de las reglas de @/lib/metrics.
import type { Order, Product, Seller, Settings, Store } from "@/api/types"
import { isOpen } from "@/features/orders/order-rules"
import { stockProblem } from "@/features/stock/stock-utils"
import { daysAgo } from "@/lib/format"
import { dailySeries, pendingOrders, summarize, waitMinutes } from "@/lib/metrics"
import { stockOf } from "@/lib/stock"

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""))

const minuteOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes()

/** Ventas y pedidos de hoy contra ayer hasta la misma hora (comparar con el día entero de ayer engaña). */
export function todayVsYesterday(orders: Order[], sellers: Seller[], now = new Date()) {
  const online = new Set(sellers.filter(s => s.connection === "ok").map(s => s.id))
  const cut = minuteOfDay(now)
  const today = orders.filter(o => daysAgo(o.createdAt, now) === 0)
  // Ayer solo de las tiendas que hoy se leen: si no, la que está caída infla la base de comparación.
  const yesterday = orders.filter(o => daysAgo(o.createdAt, now) === 1 && minuteOfDay(o.createdAt) <= cut && online.has(o.sellerId))
  return { today: summarize(today), yesterday: summarize(yesterday) }
}

/** Ventas por día de cada tienda, últimos `days` días: una fila por día y una clave por vendedor (su id). */
export function salesBySellerTrend(orders: Order[], sellers: Seller[], days = 14) {
  const series = sellers.map(s => ({ id: s.id, points: dailySeries(orders.filter(o => o.sellerId === s.id), days, l => summarize(l).sales) }))
  return (series[0]?.points ?? []).map((point, i) => {
    const row: Record<string, Date | number> = { date: point.date }
    for (const s of series) row[s.id] = s.points[i].value
    return row
  })
}

/** Ventas y pedidos por día, últimos `days` días. */
export function salesTrend(orders: Order[], days = 14) {
  const sales = dailySeries(orders, days, l => summarize(l).sales)
  const counts = dailySeries(orders, days, l => l.length)
  return sales.map((d, i) => ({ date: d.date, sales: d.value, orders: counts[i].value }))
}

/** Tramos de espera en minutos: [desde, hasta). */
const WAIT_EDGES = [0, 60, 120, 240, 480, 1440, Infinity]

/** Pedidos por confirmar por tramo de espera, separados en dentro / fuera del límite. */
export function waitBuckets(orders: Order[], settings: Settings, labels: string[]) {
  const limit = settings.waitThresholdHours * 60
  const pending = pendingOrders(orders)
  return labels.map((bucket, i) => {
    const [from, to] = [WAIT_EDGES[i], WAIT_EDGES[i + 1]]
    const n = pending.filter(o => waitMinutes(o) >= from && waitMinutes(o) < to).length
    const late = from >= limit
    return { bucket, within: late ? 0 : n, late: late ? n : 0 }
  })
}

/** Pedidos en curso con entrega para hoy o atrasada, por día y franja. */
export function dueOrders(orders: Order[]) {
  const today = new Date().toLocaleDateString("sv") // AAAA-MM-DD en hora local
  return orders
    .filter(o => isOpen(o) && o.deliveryDate && o.deliveryDate <= today)
    .map(order => ({ order, late: order.deliveryDate! < today }))
    .sort((a, b) => `${a.order.deliveryDate} ${a.order.deliverySlot ?? "~"}`.localeCompare(`${b.order.deliveryDate} ${b.order.deliverySlot ?? "~"}`, undefined, { numeric: true }))
}

/** Artículos con alguna tienda bajo el mínimo, y cuánto queda disponible en cada una de esas tiendas. */
export function lowProducts(products: Product[], stores: Store[]) {
  const active = stores.filter(s => s.active)
  const ids = active.map(s => s.id)
  return products
    .filter(p => p.minStock > 0 && stockProblem(p, ids).low)
    .map(product => ({
      product,
      stores: active.map(store => ({ store, available: stockOf(product, store.id).available })).filter(s => s.available < product.minStock),
    }))
}
