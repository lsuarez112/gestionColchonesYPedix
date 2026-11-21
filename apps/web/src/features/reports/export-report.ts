// Arma los reportes exportables (las mismas filas que el mockup) y descarga el CSV.
import type { Order, Seller, Settings } from "@/api/types"
import labels from "@/data/labels.json"
import { daysAgo, formatLastRead, formatPhone, formatTime, startOfDay } from "@/lib/format"
import { isOverdue, summarize, waitMinutes } from "@/lib/metrics"
import copy from "./copy.json"
import { addDays, capitalize, fill, formatNumericDate, isoDate, mondayOf, parseIso } from "./report-data"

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
  /** AAAA-MM-DD, para el período "Entre dos fechas". */
  from: string
  to: string
}

export interface BuiltReport {
  lines: (string | number)[][]
  fileName: string
  from: Date
  to: Date
  orders: number
}

const decimal = (n: number) => n.toFixed(1).replace(".", ",")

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

export function buildReport(orders: Order[], sellers: Seller[], settings: Settings, o: ExportOptions, today: Date, firstDay: Date): BuiltReport {
  const [from, to] = exportRange(o, today, firstDay)
  const a = daysAgo(to), b = daysAgo(from) + 1 // pedidos con a <= días atrás < b
  const bySeller = new Map(sellers.map(s => [s.id, s]))
  const list = sellers.filter(s => o.sellerId === ALL_SELLERS || s.id === o.sellerId)
  const inRange = orders.filter(p => daysAgo(p.createdAt) >= a && daysAgo(p.createdAt) < b)
  const mine = inRange.filter(p => o.sellerId === ALL_SELLERS || p.sellerId === o.sellerId)
  const valid = mine.filter(p => p.status !== "cancelled")
  const cancelled = (l: Order[]) => l.filter(p => p.status === "cancelled").length
  const dateOf = (p: Order) => startOfDay(p.createdAt)
  const h = copy.csv.headers
  let lines: (string | number)[][] = []

  if (o.type === "sellers") {
    const total = summarize(inRange).sales
    const hasPrevious = b + (b - a) <= daysAgo(firstDay) + 1 // el período anterior, de igual duración
    lines = [h.sellers, ...list.map(s => {
      const own = mine.filter(p => p.sellerId === s.id), r = summarize(own)
      const before = hasPrevious ? summarize(orders.filter(p => p.sellerId === s.id && daysAgo(p.createdAt) >= b && daysAgo(p.createdAt) < b + (b - a))).sales : null
      return [s.name, s.zone, r.sales, total ? decimal((r.sales / total) * 100) : "", r.orders, Math.round(r.averageTicket), r.cancelled,
        decimal(r.orders ? (r.cancelled / r.orders) * 100 : 0), r.pending, before ?? "", before ? decimal(((r.sales - before) / before) * 100) : "",
        s.connection === "ok" ? copy.csv.yes : fill(copy.csv.no, { when: formatLastRead(s.minutesSinceRead) })]
    })]
  }

  if (o.type === "time") {
    const key = (d: Date) => (o.group === "day" ? isoDate(d) : o.group === "week" ? isoDate(mondayOf(d)) : isoDate(d).slice(0, 7))
    const label = (k: string) =>
      o.group === "day" ? formatNumericDate(parseIso(k))
        : o.group === "week" ? fill(copy.csv.weekOf, { date: formatNumericDate(parseIso(k)) })
        : capitalize(parseIso(`${k}-01`).toLocaleDateString("es-AR", { month: "long", year: "numeric" }))
    const byKey = new Map<string, Order[]>()
    for (const p of mine) { const k = `${key(dateOf(p))}|${p.sellerId}`; byKey.set(k, [...(byKey.get(k) ?? []), p]) }
    // Se recorren todos los días del rango: los períodos sin pedidos salen en cero en vez de faltar.
    const keys = [...new Set(Array.from({ length: b - a }, (_, k) => key(addDays(from, k))))]
    lines = [h.time, ...keys.flatMap(k => list.map(s => {
      const l = byKey.get(`${k}|${s.id}`) ?? [], r = summarize(l)
      return [label(k), s.name, r.orders, r.sales, Math.round(r.averageTicket), cancelled(l)]
    }))]
  }

  if (o.type === "products" || o.type === "mix") {
    const perSeller = o.type === "mix"
    const acc = new Map<string, { sellerId: string; sku: string; name: string; units: number; sales: number; orders: number; stores: Set<string> }>()
    for (const p of valid) for (const i of p.items) {
      const k = (perSeller ? `${p.sellerId}|` : "") + i.sku
      const x = acc.get(k) ?? { sellerId: p.sellerId, sku: i.sku, name: i.name, units: 0, sales: 0, orders: 0, stores: new Set<string>() }
      x.units += i.quantity; x.sales += i.price * i.quantity; x.orders++; x.stores.add(p.sellerId)
      acc.set(k, x)
    }
    const rows = [...acc.values()].sort((x, y) => y.sales - x.sales)
    const total = rows.reduce((t, x) => t + x.sales, 0)
    lines = perSeller
      ? [h.mix, ...list.flatMap(s => {
          const own = rows.filter(x => x.sellerId === s.id), t = own.reduce((n, x) => n + x.sales, 0)
          return own.map(x => [s.name, x.sku, x.name, x.units, x.sales, x.orders, decimal((x.sales / t) * 100)])
        })]
      : [h.products, ...rows.map(x => [x.sku, x.name, x.units, x.sales, x.orders, Math.round(x.sales / x.units), decimal((x.sales / total) * 100), x.stores.size])]
  }

  if (o.type === "detail")
    lines = [h.detail, ...mine.flatMap(p => {
      const s = bySeller.get(p.sellerId)
      return p.items.map(i => [p.number, formatNumericDate(dateOf(p)), formatTime(p.createdAt), s?.name ?? "", s?.zone ?? "", p.customerName,
        formatPhone(p.customerPhone), labels.deliveryMethod[p.deliveryMethod], p.customerAddress ?? "", labels.paymentMethod[p.paymentMethod],
        labels.orderStatus[p.status], i.sku, i.name, i.quantity, i.price, i.price * i.quantity, p.total])
    })]

  if (o.type === "pending")
    lines = [h.pending, ...mine.filter(p => p.status === "pending").sort((x, y) => waitMinutes(y) - waitMinutes(x)).map(p => [
      p.number, formatNumericDate(dateOf(p)), formatTime(p.createdAt), decimal(waitMinutes(p) / 60), isOverdue(p, settings) ? copy.csv.yes : "No",
      bySeller.get(p.sellerId)?.name ?? "", p.customerName, formatPhone(p.customerPhone), labels.deliveryMethod[p.deliveryMethod], p.total])]

  const base = o.type === "time" ? fill(copy.csv.files.time, { group: copy.csv.groupFile[o.group] }) : copy.csv.files[o.type]
  const fileName = [base, isoDate(from), isoDate(to), ...(o.sellerId === ALL_SELLERS ? [] : [o.sellerId])].join("_") + ".csv"
  return { lines, fileName, from, to, orders: mine.length }
}

/* ---------- CSV ---------- */
// Los textos vienen de Pedix (clientes, productos): si traen ; o comillas van entre comillas, y si empiezan
// como una fórmula (=, +, -, @) se les antepone un apóstrofo para que la planilla no los ejecute.
const csvCell = (x: string | number) => {
  let t = String(x ?? "")
  if (typeof x === "string" && /^[=+\-@\t\r]/.test(t) && !/^-?[\d.,]+$/.test(t)) t = `'${t}`
  return /[;"\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t
}

/** Excel con configuración regional es-AR espera punto y coma como separador y BOM para leer tildes y ñ. */
export const toCsv = (lines: (string | number)[][]) => "﻿" + lines.map(l => l.map(csvCell).join(";")).join("\r\n")

export function downloadCsv(fileName: string, lines: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(lines)], { type: "text/csv;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
