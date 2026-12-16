// Avisa cuando entra un pedido mientras la app está abierta. Los datos completos se releen cada varios minutos, así que
// cada 20 s se pregunta solo cuál es el último; si hay uno nuevo, se relee todo y se avisa.
import { useEffect } from "react"
import { useNavigate } from "react-router"
import { getOrders, getPedixInbox, getSellers, request } from "@/api"
import { refreshData } from "@/api/data-provider"
import { fill, formatCurrency } from "@/lib/format"
import { alertOutside, alertSettings, enableSystemAlerts, loadSound, setAlertSettings, systemPermission } from "@/lib/order-alerts"
import { isOwnOrder } from "@/lib/orders"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import { NAV } from "./navigation"

const t = NAV.orderAlerts
const EVERY_MS = 20_000
const LAST_KEY = "gestor:ultimo-aviso"

interface Latest {
  order: number
  /** De la bandeja de Pedix: pedidos que no entraron solos. */
  inbox: number
}

/** Con la app abierta en varias pestañas, avisa una sola. */
function claim({ order, inbox }: Latest) {
  const key = `${order}-${inbox}`
  try {
    if (localStorage.getItem(LAST_KEY) === key) return false
    localStorage.setItem(LAST_KEY, key)
  } catch {
    // sin almacenamiento: avisan todas
  }
  return true
}

/** Lo que entró después de `seen`, como avisos para mostrar, y hasta dónde se leyó. */
async function readNew(seen: Latest) {
  const [orders, sellers, inbox] = await Promise.all([getOrders(), getSellers(), getPedixInbox()])
  const fresh = orders.filter(o => o.id > seen.order && !isOwnOrder(o.number))
  const unresolved = inbox.orders.filter(o => o.id > seen.inbox)
  const alerts = []
  if (fresh.length === 1) {
    const [o] = fresh
    alerts.push({
      title: fill(t.one, { number: o.number }),
      body: [o.customerName, sellers.find(s => s.id === o.sellerId)?.name, formatCurrency(o.total)].filter(Boolean).join(" · "),
      url: `/pedidos?pedido=${encodeURIComponent(o.number)}`,
    })
  } else if (fresh.length > 1) {
    alerts.push({ title: fill(t.many, { count: fresh.length }), body: fresh.map(o => `${o.number} ${o.customerName}`).join(", "), url: "/pedidos?estado=pending" })
  }
  if (unresolved.length) {
    alerts.push({
      title: unresolved.length === 1 ? t.reviewOne : fill(t.reviewMany, { count: unresolved.length }),
      body: unresolved.map(o => o.customerName ?? `#${o.pedixOrderId}`).join(", "),
      url: "/pedidos",
    })
  }
  return {
    alerts,
    // Si la relectura falló, acá vuelven los datos viejos y se reintenta en la próxima vuelta.
    read: { order: Math.max(seen.order, ...orders.map(o => o.id)), inbox: Math.max(seen.inbox, ...inbox.orders.map(o => o.id)) },
  }
}

export function OrderAlerts() {
  const navigate = useNavigate()

  useEffect(() => {
    if (!can("orders")) return
    void loadSound()
    const open = (url: string) => void navigate(url)

    if (systemPermission() === "default" && !alertSettings().offered) {
      setAlertSettings({ offered: true })
      toast(t.offer, {
        description: t.offerDescription,
        duration: 30_000,
        action: { label: t.enable, onClick: () => void enableSystemAlerts().then(ok => (ok ? toast.success(t.enabled) : toast.warning(t.blocked, { description: t.blockedDescription }))) },
      })
    }

    let timer = 0
    let stopped = false
    let seen: Latest | null = null
    const check = async () => {
      try {
        const latest = await request<Latest>("GET", "/orders/latest")
        if (stopped) return
        if (!seen) seen = latest
        else if (latest.order > seen.order || latest.inbox > seen.inbox) {
          refreshData()
          const { alerts, read } = await readNew(seen)
          if (stopped) return
          seen = read
          if (alerts.length && claim(latest)) {
            for (const alert of alerts) toast.info(alert.title, { description: alert.body, duration: 20_000, action: { label: t.open, onClick: () => open(alert.url) } })
            await alertOutside(alerts[0], open)
          }
        }
      } catch {
        // Sin señal: se prueba de nuevo en la próxima vuelta.
      }
      if (!stopped) timer = window.setTimeout(check, EVERY_MS)
    }
    void check()

    const onMessage = (event: MessageEvent<{ openUrl?: string }>) => {
      if (event.data?.openUrl) open(event.data.openUrl)
    }
    navigator.serviceWorker?.addEventListener("message", onMessage)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      navigator.serviceWorker?.removeEventListener("message", onMessage)
    }
  }, [navigate])

  return null
}
