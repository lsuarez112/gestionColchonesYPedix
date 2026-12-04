import { getAccount, getAlerts, getDocuments, getOrders, getProducts, getSellers, useData } from "@/api"
import { offlineSellers, openAlerts } from "@/lib/metrics"
import { isAdmin } from "@/lib/session"
import { shortages } from "@/lib/stock"

type Read<T extends () => Promise<unknown>> = Awaited<ReturnType<T>>
type Data = [Read<typeof getAlerts>, Read<typeof getOrders>, Read<typeof getProducts>, Read<typeof getDocuments>, Read<typeof getSellers>, Read<typeof getAccount>]

function count([alerts, orders, products, documents, sellers, { settings, users }]: Data) {
  const online = sellers.filter(s => s.connection === "ok")
  return {
    counts: {
      alerts: openAlerts(alerts, settings).length,
      /** Pedidos que no se pueden cumplir con lo que hay en su tienda. */
      shortages: orders.filter(o => shortages(o, products).length).length,
      /** Traslados por salir o en camino. */
      transfers: documents.filter(d => d.status === "pending" || d.status === "in_transit").length,
      /** Registros que esperan el alta de un administrador. */
      users: isAdmin() ? users.filter(u => u.status === "pending").length : 0,
      orders: orders.filter(o => o.status === "pending").length,
    } as Record<string, number>,
    minutesSinceRead: online.length ? Math.min(...online.map(s => s.minutesSinceRead)) : 0,
    offline: offlineSellers(sellers).length,
  }
}

let last: { data: Data; result: ReturnType<typeof count> } | undefined
/** Lo piden varios contadores a la vez: se calcula una vez por lectura de datos. */
function countOnce(data: Data) {
  if (!last || data.some((d, i) => d !== last!.data[i])) last = { data, result: count(data) }
  return last.result
}

/** Contadores de la navegación y frescura de los datos, siempre a la vista. */
export function useNavCounts() {
  return countOnce([useData(getAlerts), useData(getOrders), useData(getProducts), useData(getDocuments), useData(getSellers), useData(getAccount)])
}
