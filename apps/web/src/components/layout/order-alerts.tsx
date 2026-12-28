// Avisa cuando entra un pedido mientras la app está abierta. Los datos completos se releen cada varios minutos, así que
// cada 20 s se pregunta solo cuál es el último; si hay uno nuevo, se piden solo los que entraron y se suman a la lista.
// Con cientos de equipos abiertos, releer todo en cada pedido frenaría el servidor.
import { useEffect } from "react"
import { useNavigate } from "react-router"
import { getOrders, getPedixInbox, getProducts, getSellers, type Order, type PedixInbox, request } from "@/api"
import { refreshData } from "@/api/data-provider"
import { fill, formatCurrency } from "@/lib/format"
import { alertOutside, alertSettings, enableSystemAlerts, loadSound, setAlertSettings, systemPermission } from "@/lib/order-alerts"
import { isOwnOrder } from "@/lib/orders"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import { NAV } from "./navigation"

const t = NAV.orderAlerts
const EVERY_MS = 20_000
/** Si falla, se espera cada vez más, hasta esto: insistir juntos no deja que el servidor se recupere. */
const MAX_WAIT_MS = 5 * 60_000
/** Los equipos no piden el pedido nuevo todos a la vez. */
const SPREAD_MS = 10_000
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

/** Lo que entró después de `seen`, sumado a los datos en pantalla, y los avisos para mostrar. */
async function readNew(seen: Latest, latest: Latest) {
  const [added, inbox, sellers] = await Promise.all([
    latest.order > seen.order ? request<Order[]>("GET", `/orders?after=${seen.order}`) : [],
    latest.inbox > seen.inbox ? request<PedixInbox>("GET", `/pedix/inbox?after=${seen.inbox}`) : null,
    getSellers(),
  ])
  const ids = new Set(added.map(o => o.id))
  const changes = new Map<unknown, "reload" | ((before: never) => unknown)>([
    [getOrders, (before: Order[]) => [...added, ...before.filter(o => !ids.has(o.id))]],
    [getPedixInbox, (before: PedixInbox): PedixInbox => {
      const pending = inbox ? [...inbox.orders, ...before.orders.filter(o => !inbox.orders.some(x => x.id === o.id))] : before.orders
      return {
        unreadable: inbox?.unreadable ?? before.unreadable,
        accounts: inbox?.accounts ?? before.accounts,
        // Los que otro resolvió ya son pedidos.
        orders: pending.filter(p => !added.some(o => o.externalRef === p.pedixOrderId && (p.sellerId ?? o.sellerId) === o.sellerId)),
      }
    }],
  ])
  // Un pedido nuevo reserva stock: lo relee quien arma, prepara o repone.
  if (can("orders", "edit") || can("fulfillment", "edit") || can("stock") || can("documents")) changes.set(getProducts, "reload")
  refreshData(changes)

  const fresh = added.filter(o => !isOwnOrder(o.number))
  const unresolved = inbox?.orders ?? []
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
    read: { order: Math.max(latest.order, ...ids), inbox: Math.max(latest.inbox, ...unresolved.map(o => o.id)) },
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
    let failures = 0
    const check = async () => {
      try {
        const latest = await request<Latest>("GET", "/orders/latest")
        if (stopped) return
        if (!seen) seen = latest
        else if (latest.order > seen.order || latest.inbox > seen.inbox) {
          await new Promise(resolve => window.setTimeout(resolve, Math.random() * SPREAD_MS))
          if (stopped) return
          const { alerts, read } = await readNew(seen, latest)
          if (stopped) return
          seen = read
          if (alerts.length && claim(latest)) {
            for (const alert of alerts) toast.info(alert.title, { description: alert.body, duration: 20_000, action: { label: t.open, onClick: () => open(alert.url) } })
            await alertOutside(alerts[0], open)
          }
        }
        failures = 0
      } catch {
        // Sin señal o el servidor no da abasto: se prueba de nuevo, cada vez más espaciado.
        failures++
      }
      if (!stopped) timer = window.setTimeout(check, Math.min(MAX_WAIT_MS, EVERY_MS * 2 ** failures))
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
