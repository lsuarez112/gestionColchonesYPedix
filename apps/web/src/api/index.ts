// Capa de datos. Hoy lee los JSON de src/data; cuando exista el backend, cada función pasa a ser
// un fetch a `${import.meta.env.VITE_API_URL}/...` con la misma forma de respuesta y la UI no cambia.
// Las pantallas leen con `useData(getX)`: misma promesa por versión de los datos (ver resource.ts).
import accountJson from "@/data/account.json"
import alertsJson from "@/data/alerts.json"
import catalogJson from "@/data/catalog.json"
import ordersJson from "@/data/orders.json"
import sellersJson from "@/data/sellers.json"
import { startOfDay } from "@/lib/format"
import { resource } from "./resource"
import type { Account, Alert, Catalog, Order, Seller } from "./types"

export type * from "./types"
export { DataProvider, useData, useDataRefresh } from "./data-provider"

// En los JSON las fechas son relativas a hoy (días atrás + minuto del día), igual que en la maqueta.
// La API real devolverá `createdAt` en ISO 8601.
function relativeDate(daysAgo: number, minuteOfDay: number) {
  const date = startOfDay(new Date())
  date.setDate(date.getDate() - daysAgo)
  date.setMinutes(minuteOfDay)
  return date
}

export const getSellers = resource(() => sellersJson as Seller[])

export const getOrders = resource((): Order[] =>
  ordersJson.orders.map(({ daysAgo, minuteOfDay, ...order }) => ({
    ...(order as Omit<Order, "createdAt">),
    createdAt: relativeDate(daysAgo, minuteOfDay),
  })),
)

export const getAlerts = resource(() => alertsJson as Alert[])
export const getCatalog = resource(() => catalogJson as unknown as Catalog)
export const getAccount = resource(() => accountJson as Account)

/** Usuario con la sesión abierta. Lo resolverá el login. */
export const CURRENT_USER_ID = "julio"
