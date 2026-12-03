// Cálculos de Reportes: índice día × vendedor, fechas del calendario y mapa de calor. Sin JSX.
import type { Order, Seller } from "@/api/types"
import { daysAgo, startOfDay } from "@/lib/format"

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""))

/* ---------- Fechas ---------- */
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
/** Lunes de la semana de la fecha. */
export const mondayOf = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7))
const two = (n: number) => String(n).padStart(2, "0")
/** 2026-11-19 (fecha local, no UTC). */
export const isoDate = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
export const parseIso = (t: string) => new Date(`${t}T00:00`)
export const isValidIso = (t: string | null): t is string => !!t && /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(parseIso(t).getTime())
export const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const LONG = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })
export const formatNumericDate = (d: Date) => LONG.format(d)
const dayMonth = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long" })
export const formatDayMonthLong = (d: Date) => dayMonth.format(d)
export const formatMonthYear = (d: Date) => capitalize(d.toLocaleDateString("es-AR", { month: "long", year: "numeric" }))
export const formatWeekdayLong = (d: Date) => capitalize(d.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" }))
export const weekdayShort = (d: Date) => capitalize(d.toLocaleDateString("es-AR", { weekday: "short" }).replace(".", ""))

/* ---------- Índice día × vendedor ---------- */
export interface Cell { orders: number; sales: number }
const EMPTY: Cell = { orders: 0, sales: 0 }

export interface ReportData {
  /** Días con datos (hasta hoy): la antigüedad del pedido más viejo + 1. */
  dataDays: number
  today: Date
  firstDay: Date
  cell: (ago: number, sellerId: string) => Cell
  total: (ago: number, sellers?: Seller[]) => Cell
  /** Total de un rango de fechas (solo cuenta los días con datos). */
  range: (from: Date, days: number) => Cell
  hasData: (d: Date) => boolean
  ago: (d: Date) => number
}

/** Días de pedidos que manda la API (docs/api-contract.md). */
const MAX_DAYS = 90

export function buildReportData(orders: Order[], sellers: Seller[]): ReportData {
  const today = startOfDay(new Date())
  // Más atrás solo llegan los que siguen abiertos: contarlos mostraría días incompletos.
  const dataDays = Math.min(MAX_DAYS, Math.max(1, ...orders.map(o => daysAgo(o.createdAt))) + 1)
  const index = new Map<string, Cell>()
  for (const o of orders) {
    const key = `${daysAgo(o.createdAt)}|${o.sellerId}`
    const c = index.get(key) ?? { orders: 0, sales: 0 }
    c.orders++
    if (o.status !== "cancelled") c.sales += o.total
    index.set(key, c)
  }
  const cell = (ago: number, sellerId: string) => index.get(`${ago}|${sellerId}`) ?? EMPTY
  const total = (ago: number, list = sellers) => list.reduce((t, s) => { const c = cell(ago, s.id); return { orders: t.orders + c.orders, sales: t.sales + c.sales } }, { ...EMPTY })
  const ago = (d: Date) => Math.round((today.getTime() - startOfDay(d).getTime()) / 864e5)
  const hasData = (d: Date) => ago(d) >= 0 && ago(d) < dataDays
  const range = (from: Date, days: number) =>
    Array.from({ length: days }, (_, k) => addDays(from, k)).filter(hasData).reduce((t, d) => { const c = total(ago(d)); return { orders: t.orders + c.orders, sales: t.sales + c.sales } }, { ...EMPTY })
  return { dataDays, today, firstDay: addDays(today, -(dataDays - 1)), cell, total, range, hasData, ago }
}

/** Un vendedor sin conexión no tiene datos de hoy: es un guion, no un cero. */
export const isMissingToday = (seller: Seller, ago: number) => seller.connection !== "ok" && ago === 0

/* ---------- Mapa de calor ---------- */
/**
 * Columnas de semanas (domingo a sábado) hasta hoy. El componente pinta por
 * nivel (0 a 4, según el conteo), así que `count` lleva el nivel del día frente al máximo; los importes
 * reales salen por fecha en `byDate`.
 */
export function heatmapColumns(data: ReportData) {
  const byDate = new Map<string, Cell>()
  let max = 0
  for (let ago = 0; ago < data.dataDays; ago++) {
    const c = data.total(ago)
    byDate.set(isoDate(addDays(data.today, -ago)), c)
    max = Math.max(max, c.sales)
  }
  const level = (sales: number) => (sales <= 0 || max <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((sales / max) * 4))))
  // Siempre 13 semanas o más: con pocas columnas los cuadrados ocuparían toda la pantalla.
  const first = data.dataDays < 85 ? addDays(data.today, -84) : data.firstDay
  const start = addDays(first, -first.getDay())
  const weeks = Math.floor((data.today.getTime() - start.getTime()) / (7 * 864e5)) + 1
  const columns = Array.from({ length: weeks }, (_, w) => ({
    bin: w,
    bins: Array.from({ length: 7 }, (_, d) => {
      const date = addDays(start, w * 7 + d)
      return { bin: d, date, count: level(byDate.get(isoDate(date))?.sales ?? 0) }
    }),
  }))
  return { columns, byDate }
}
