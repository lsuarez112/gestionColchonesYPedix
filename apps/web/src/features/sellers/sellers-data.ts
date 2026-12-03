// Cálculos y utilidades de Vendedores y su ficha. Sin JSX.
import { useCallback } from "react"
import { useSearchParams } from "react-router"
import type { Order, Seller, Store } from "@/api/types"
import labels from "@/data/labels.json"
import type { Period } from "@/lib/metrics"
import { pendingOrders } from "@/lib/metrics"

export const PERIODS = Object.keys(labels.period) as Period[]

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""))

/** Período compartido entre pantallas: `?periodo=today|d7|d30`, por defecto 7 días. */
export function usePeriod(): [Period, (period: Period) => void] {
  const [params, setParams] = useSearchParams()
  const period = PERIODS.find(p => p === params.get("periodo")) ?? "d7"
  const setPeriod = useCallback(
    (next: Period) => setParams(prev => { const q = new URLSearchParams(prev); q.set("periodo", next); return q }, { replace: true }),
    [setParams],
  )
  return [period, setPeriod]
}

/** Días que dibuja un gráfico para el período (hoy sola no alcanza para una serie). */
export const chartDays = (period: Period) => (period === "d30" ? 30 : 7)

/** Tiendas de las que saca la mercadería, la preferida primero. */
export const storeNames = (seller: Seller, stores: Store[]) => seller.storeIds.map(id => stores.find(s => s.id === id)?.name ?? id).join(", ")

/** Primero los que no se pueden leer, después los que tienen más pedidos por confirmar. */
export function sortByAttention(sellers: Seller[], orders: Order[]) {
  const pending = pendingOrders(orders)
  const count = (s: Seller) => pending.filter(o => o.sellerId === s.id).length
  return [...sellers].sort((a, b) => Number(a.connection === "ok") - Number(b.connection === "ok") || count(b) - count(a))
}

/** Enlace a Pedidos con el período y el vendedor. */
export const ordersLink = (period: Period, sellerId: string) => `/pedidos?periodo=${period}&vendedor=${encodeURIComponent(sellerId)}`
/** Abrir un pedido es navegar a Pedidos con `?pedido=%23NNNN`. */
export const orderLink = (number: string, period: Period, sellerId: string) => `${ordersLink(period, sellerId)}&pedido=${encodeURIComponent(number)}`
