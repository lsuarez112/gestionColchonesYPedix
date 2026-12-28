// Arma los reportes exportables (las mismas filas que el mockup). El archivo lo genera export-files.ts.
import type { Order, Seller, Settings } from "@/api/types"
import labels from "@/data/labels.json"
import { daysAgo, fill, formatLastRead, formatPhone, formatTime, startOfDay } from "@/lib/format"
import { isOverdue, summarize, waitMinutes } from "@/lib/metrics"
import { NO_SELLER, sellerIdOf } from "@/lib/no-seller"
import { paymentLabel } from "@/lib/payment-label"
import copy from "./copy.json"
import type { ColumnKind, ExportFormat, ReportCell, ReportTable } from "./export-files"
import { addDays, capitalize, formatNumericDate, isoDate, mondayOf, parseIso } from "./report-data"

export type ReportType = keyof typeof copy.dialog.types
export type ExportPeriod = keyof typeof copy.dialog.periods
export type ExportGroup = keyof typeof copy.dialog.groups

export const REPORT_TYPES = Object.keys(copy.dialog.types) as ReportType[]
export const EXPORT_PERIODS = Object.keys(copy.dialog.periods) as ExportPeriod[]
export const EXPORT_GROUPS = Object.keys(copy.dialog.groups) as ExportGroup[]
export const ALL_SELLERS = "all"

export interface ExportOptions {
  type: ReportType
  period: ExportPeriod
  sellerId: string
  group: ExportGroup
  format: ExportFormat
  /** AAAA-MM-DD, para el período "Entre dos fechas". */
  from: string
  to: string
}

export interface BuiltReport extends ReportTable {
  /** Sin extensión: la pone el formato elegido. */
  fileName: string
  from: Date
  to: Date
  orders: number
}

/** Tipo de cada columna, en el mismo orden que copy.csv.headers. */
const KINDS: Record<ReportType, ColumnKind[]> = {
  sellers: ["text", "text", "money", "decimal", "integer", "money", "integer", "decimal", "integer", "money", "decimal", "text"],
  time: ["date", "text", "integer", "money", "money", "integer"],
  products: ["text", "text", "integer", "money", "integer", "money", "decimal", "integer"],
  mix: ["text", "text", "text", "integer", "money", "integer", "decimal"],
  detail: ["text", "date", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "integer", "money", "money", "money"],
  pending: ["text", "date", "text", "decimal", "text", "text", "text", "text", "text", "money"],
}

/** Período elegido como [desde, hasta], recortado a los días que tienen datos. */
export function exportRange(o: ExportOptions, today: Date, firstDay: Date): [Date, Date] {
  const month = new Date(today.getFullYear(), today.getMonth(), 1)
  const ranges: Record<ExportPeriod, [Date, Date]> = {
    today: [today, today],
    d7: [addDays(today, -6), today],
    d30: [addDays(today, -29), today],
    week: [mondayOf(today), today],
    month: [month, today],
    lastMonth: [new Date(month.getFullYear(), month.getMonth() - 1, 1), addDays(month, -1)],
    dates: [parseIso(o.from || isoDate(today)), parseIso(o.to || isoDate(today))],
  }
  let [from, to] = ranges[o.period]
  if (from > to) [from, to] = [to, from]
  return [from < firstDay ? firstDay : from, to > today ? today : to]
}

export const rangeLabel = (from: Date, to: Date) =>
  +from === +to ? formatNumericDate(from) : fill(copy.dialog.range, { from: formatNumericDate(from), to: formatNumericDate(to) })

export function buildReport(orders: Order[], sellers: Seller[], settings: Settings, o: ExportOptions, today: Date, firstDay: Date): BuiltReport {
  const [from, to] = exportRange(o, today, firstDay)
  const a = daysAgo(to), b = daysAgo(from) + 1 // pedidos con a <= días atrás < b
  const bySeller = new Map(sellers.map(s => [s.id, s]))
  const list = sellers.filter(s => o.sellerId === ALL_SELLERS || s.id === o.sellerId)
  const inRange = orders.filter(p => daysAgo(p.createdAt) >= a && daysAgo(p.createdAt) < b)
  const mine = inRange.filter(p => o.sellerId === ALL_SELLERS || sellerIdOf(p) === o.sellerId)
  const valid = mine.filter(p => p.status !== "cancelled")
  const cancelled = (l: Order[]) => l.filter(p => p.status === "cancelled").length
  const dateOf = (p: Order) => startOfDay(p.createdAt)
  let rows: ReportCell[][] = []

  if (o.type === "sellers") {
    const total = summarize(inRange).sales
    const hasPrevious = b + (b - a) <= daysAgo(firstDay) + 1 // el período anterior, de igual duración
    rows = list.map(s => {
      const own = mine.filter(p => sellerIdOf(p) === s.id), r = summarize(own)
      const before = hasPrevious ? summarize(orders.filter(p => sellerIdOf(p) === s.id && daysAgo(p.createdAt) >= b && daysAgo(p.createdAt) < b + (b - a))).sales : null
      return [s.name, s.zone, r.sales, total ? (r.sales / total) * 100 : null, r.orders, Math.round(r.averageTicket), r.cancelled,
        r.orders ? (r.cancelled / r.orders) * 100 : 0, r.pending, before, before ? ((r.sales - before) / before) * 100 : null,
        s.connection === "ok" ? copy.csv.yes : fill(copy.csv.no, { when: formatLastRead(s.minutesSinceRead) })]
    })
  }

  if (o.type === "time") {
    const key = (d: Date) => (o.group === "day" ? isoDate(d) : o.group === "week" ? isoDate(mondayOf(d)) : isoDate(d).slice(0, 7))
    const label = (k: string): ReportCell =>
      o.group === "day" ? parseIso(k)
        : o.group === "week" ? fill(copy.csv.weekOf, { date: formatNumericDate(parseIso(k)) })
        : capitalize(parseIso(`${k}-01`).toLocaleDateString("es-AR", { month: "long", year: "numeric" }))
    const byKey = new Map<string, Order[]>()
    for (const p of mine) { const k = `${key(dateOf(p))}|${sellerIdOf(p)}`; byKey.set(k, [...(byKey.get(k) ?? []), p]) }
    // Se recorren todos los días del rango: los períodos sin pedidos salen en cero en vez de faltar.
    const keys = [...new Set(Array.from({ length: b - a }, (_, k) => key(addDays(from, k))))]
    rows = keys.flatMap(k => list.map(s => {
      const l = byKey.get(`${k}|${s.id}`) ?? [], r = summarize(l)
      return [label(k), s.name, r.orders, r.sales, Math.round(r.averageTicket), cancelled(l)]
    }))
  }

  if (o.type === "products" || o.type === "mix") {
    const perSeller = o.type === "mix"
    const acc = new Map<string, { sellerId: string; sku: string; name: string; units: number; sales: number; orders: number; stores: Set<string> }>()
    for (const p of valid) for (const i of p.items) {
      const k = (perSeller ? `${sellerIdOf(p)}|` : "") + i.sku
      const x = acc.get(k) ?? { sellerId: sellerIdOf(p), sku: i.sku, name: i.name, units: 0, sales: 0, orders: 0, stores: new Set<string>() }
      // Lo bonificado sale pero no suma ventas; un artículo en dos renglones cuenta un pedido.
      x.units += i.quantity; x.sales += i.bonus ? 0 : i.price * i.quantity; x.stores.add(sellerIdOf(p))
      if (p.items.find(j => j.sku === i.sku) === i) x.orders++
      acc.set(k, x)
    }
    const sold = [...acc.values()].sort((x, y) => y.sales - x.sales)
    const total = sold.reduce((t, x) => t + x.sales, 0)
    rows = perSeller
      ? list.flatMap(s => {
          const own = sold.filter(x => x.sellerId === s.id), t = own.reduce((n, x) => n + x.sales, 0)
          return own.map(x => [s.name, x.sku, x.name, x.units, x.sales, x.orders, t ? (x.sales / t) * 100 : 0])
        })
      : sold.map(x => [x.sku, x.name, x.units, x.sales, x.orders, Math.round(x.sales / x.units), total ? (x.sales / total) * 100 : 0, x.stores.size])
  }

  if (o.type === "detail")
    rows = mine.flatMap(p => {
      const s = bySeller.get(sellerIdOf(p))
      return p.items.map(i => [p.number, dateOf(p), formatTime(p.createdAt), s?.name ?? "", s?.zone ?? "", p.customerName,
        formatPhone(p.customerPhone), labels.deliveryMethod[p.deliveryMethod], p.customerAddress ?? "", paymentLabel(p),
        labels.orderStatus[p.status], i.sku, `${i.variant ? `${i.name} · ${i.variant}` : i.name}${i.bonus ? ` (${labels.bonus})` : ""}`, i.quantity, i.price, i.bonus ? 0 : i.price * i.quantity, p.total])
    })

  if (o.type === "pending")
    rows = mine.filter(p => p.status === "pending").sort((x, y) => waitMinutes(y) - waitMinutes(x)).map(p => [
      p.number, dateOf(p), formatTime(p.createdAt), waitMinutes(p) / 60, isOverdue(p, settings) ? copy.csv.yes : "No",
      bySeller.get(sellerIdOf(p))?.name ?? "", p.customerName, formatPhone(p.customerPhone), labels.deliveryMethod[p.deliveryMethod], p.total])

  const base = o.type === "time" ? fill(copy.csv.files.time, { group: copy.csv.groupFile[o.group] }) : copy.csv.files[o.type]
  const fileName = [base, isoDate(from), isoDate(to), ...(o.sellerId === ALL_SELLERS ? [] : [o.sellerId === NO_SELLER ? "sin-vendedor" : o.sellerId])].join("_")
  const kinds = KINDS[o.type]
  const columns = copy.csv.headers[o.type].map((header, k) => ({ header, kind: o.type === "time" && k === 0 && o.group !== "day" ? "text" : kinds[k] }))
  const subtitle = fill(copy.pdfSubtitle, {
    range: rangeLabel(from, to),
    seller: o.sellerId === ALL_SELLERS ? copy.dialog.allSellers : bySeller.get(o.sellerId)?.name ?? "",
    date: formatNumericDate(today),
  })
  return { title: copy.dialog.types[o.type].name, subtitle, columns, rows, fileName, from, to, orders: mine.length }
}
