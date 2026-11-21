// Cálculos del dashboard de Hoy. Sin JSX: todo sale de los datos y de las reglas de @/lib/metrics.
import type { Alert, Catalog, FieldGroup, Order, Seller, Settings } from "@/api/types"
import { daysAgo, formatSignedPercent } from "@/lib/format"
import { dailySeries, openAlerts, pendingOrders, severity, summarize, unresolvedFields, waitMinutes } from "@/lib/metrics"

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

/** Alertas abiertas por vendedor y por gravedad (1 = precio y stock). */
export function alertsBySeller(alerts: Alert[], sellers: Seller[], settings: Settings, catalog: Catalog) {
  const open = openAlerts(alerts, settings)
  return sellers
    .map(seller => {
      const own = open.filter(a => a.sellerId === seller.id)
      const byGroup = { 1: 0, 2: 0, 3: 0 } as Record<FieldGroup, number>
      for (const a of own) {
        const g = severity(a, settings, catalog.fields)
        if (g !== 9) byGroup[g]++
      }
      return { seller, total: own.length, byGroup }
    })
    .filter(r => r.total > 0)
    .sort((a, b) => b.byGroup[1] - a.byGroup[1] || b.total - a.total)
}

export interface ProductGroup { sku: string; name: string; entries: { seller: Seller; text: string }[] }

/** Diferencias de precio y stock agrupadas por producto: si se repite en varios vendedores, es un solo problema. */
export function priceStockGroups(alerts: Alert[], sellers: Map<string, Seller>, settings: Settings, catalog: Catalog): ProductGroup[] {
  const field = new Map(catalog.fields.map(f => [f.id, f]))
  const critical = openAlerts(alerts, settings).filter(a => severity(a, settings, catalog.fields) === 1)
  const bySku = new Map<string, ProductGroup>()
  for (const alert of critical) {
    const seller = sellers.get(alert.sellerId)
    if (!seller) continue
    const text = unresolvedFields(alert, settings)
      .filter(f => field.get(f.field)?.group === 1)
      .map(f => {
        const label = (field.get(f.field)?.label ?? f.field).toLowerCase()
        return f.pricePct != null ? `${label} ${formatSignedPercent(f.pricePct)}` : label
      })
      .join(", ")
    const group = bySku.get(alert.sku) ?? { sku: alert.sku, name: alert.productName, entries: [] }
    group.entries.push({ seller, text })
    bySku.set(alert.sku, group)
  }
  return [...bySku.values()].sort((a, b) => b.entries.length - a.entries.length)
}
