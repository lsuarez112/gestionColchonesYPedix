// Reglas de negocio compartidas (las mismas que mockup/datos.js). Solo cálculos, sin JSX.
import type { Alert, AlertField, ComparedField, FieldGroup, Order, Seller, Settings } from "@/api/types"
import { daysAgo, startOfDay } from "./format"
import { sellerIdOf } from "./no-seller"

export type Period = "today" | "d7" | "d30"
/** [desde, hasta) en días atrás. */
export const PERIOD_DAYS: Record<Period, [number, number]> = { today: [0, 1], d7: [0, 7], d30: [0, 30] }

export function summarize(orders: Order[]) {
  const valid = orders.filter(o => o.status !== "cancelled")
  const sales = valid.reduce((s, o) => s + o.total, 0)
  return {
    orders: orders.length,
    sales,
    averageTicket: valid.length ? sales / valid.length : 0,
    cancelled: orders.length - valid.length,
    pending: orders.filter(o => o.status === "pending").length,
  }
}
export type Summary = ReturnType<typeof summarize>

/** Resumen de un vendedor (o de todos con null) en el período, o en el período anterior equivalente. */
export function getStats(orders: Order[], sellerId: string | null, period: Period, previous = false): Summary {
  let [from, to] = PERIOD_DAYS[period]
  if (previous) [from, to] = [to, to + (to - from)]
  return summarize(orders.filter(o => (!sellerId || sellerIdOf(o) === sellerId) && daysAgo(o.createdAt) >= from && daysAgo(o.createdAt) < to))
}

/** Variación % frente al período anterior; null si no hay base para comparar. */
export const percentChange = (current: number, previous: number) => (previous ? ((current - previous) / previous) * 100 : null)

/** Minutos que lleva esperando confirmación un pedido. */
export const waitMinutes = (o: Order, now = new Date()) => Math.max(1, (now.getTime() - o.createdAt.getTime()) / 6e4)
/** Pasó el umbral de espera: se resalta y se avisa. */
export const isOverdue = (o: Order, s: Settings) => waitMinutes(o) >= s.waitThresholdHours * 60
/** Pedidos por confirmar, el que más espera primero. */
export const pendingOrders = (orders: Order[]) => orders.filter(o => o.status === "pending").sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())

/** Serie diaria de los últimos `days` días, del más viejo a hoy. */
export function dailySeries(orders: Order[], days: number, value: (list: Order[]) => number) {
  return Array.from({ length: days }, (_, k) => {
    const ago = days - 1 - k
    const date = startOfDay(new Date())
    date.setDate(date.getDate() - ago)
    return { date, value: value(orders.filter(o => daysAgo(o.createdAt) === ago)) }
  })
}

export const offlineSellers = (sellers: Seller[]) => sellers.filter(s => s.connection !== "ok")

/* ---------- Alertas ---------- */
/** Un campo cuenta si la configuración lo compara y, si es de precio, supera la tolerancia. */
const counts = (f: AlertField, s: Settings) => s.fields[f.field] && !(f.pricePct != null && Math.abs(f.pricePct) < s.priceTolerancePct)
export const isSilenced = (f: AlertField) => !!f.ignored || (f.snoozedDays ?? 0) > 0
/** Campos que cuentan según la configuración (silenciados incluidos). */
export const activeFields = (a: Alert, s: Settings) => (a.resolved ? [] : a.fields.filter(f => counts(f, s)))
export const unresolvedFields = (a: Alert, s: Settings) => activeFields(a, s).filter(f => !isSilenced(f))
export const openAlerts = (alerts: Alert[], s: Settings) => alerts.filter(a => unresolvedFields(a, s).length)

/** 1 = precio y stock (lo más grave) … 3 = imagen y descripción; 9 si no queda nada abierto. */
export function severity(a: Alert, s: Settings, fields: ComparedField[]): FieldGroup | 9 {
  const group = new Map(fields.map(f => [f.id, f.group]))
  return Math.min(...unresolvedFields(a, s).map(f => group.get(f.field) ?? 9), 9) as FieldGroup | 9
}
