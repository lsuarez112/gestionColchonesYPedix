import { useOrders } from "@/lib/order-edits"
import { getAccount, getAlerts, getSellers, useData } from "@/api"
import { offlineSellers, openAlerts } from "@/lib/metrics"

/** Contadores de la navegación y frescura de los datos, siempre a la vista. */
export function useNavCounts() {
  const alerts = useData(getAlerts)
  const orders = useOrders()
  const sellers = useData(getSellers)
  const { settings } = useData(getAccount)
  const online = sellers.filter(s => s.connection === "ok")
  return {
    counts: {
      alerts: openAlerts(alerts, settings).length,
      orders: orders.filter(o => o.status === "pending").length,
    } as Record<string, number>,
    minutesSinceRead: online.length ? Math.min(...online.map(s => s.minutesSinceRead)) : 0,
    offline: offlineSellers(sellers).length,
  }
}
