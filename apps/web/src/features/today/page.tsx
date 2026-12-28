import { useMemo } from "react"
import { Link } from "react-router"
import { KeyRound, Plus } from "lucide-react"
import { getAccount, getDocuments, getOrders, getProducts, getSellers, getStores, useData } from "@/api"
import { AreaSparkline, LineSparkline } from "@/components/charts/sparkline"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { sellerColor } from "@/components/domain/seller-avatar"
import { StatCard, StatGrid } from "@/components/domain/stat-card"
import { DocumentStatusBadge, OrderStatusBadge } from "@/components/domain/status-badges"
import { Button } from "@/components/ui/button"
import labels from "@/data/labels.json"
import { fill, formatLongDate, plural } from "@/lib/format"
import { offlineSellers, pendingOrders, percentChange, waitMinutes } from "@/lib/metrics"
import { withNoSeller } from "@/lib/no-seller"
import { itemLabel } from "@/features/orders/order-rules"
import { can, MODULES } from "@/lib/permissions"
import { shortages } from "@/lib/stock"
import { SalesBySellerCard, WaitingCard } from "./charts"
import copy from "./copy.json"
import { OldestOrdersCard, orderTitle, SetupCard, StoreShareCard, TaskCard } from "./lists"
import { OfflineBanner } from "./offline-banner"
import { dueOrders, lowProducts, salesBySellerTrend, salesTrend, todayVsYesterday, waitBuckets } from "./today-data"

/** Hay 5 colores de vendedor: con más, las áreas superpuestas no se distinguen y se dibuja el total. */
const MAX_SERIES = 5
const NO_ORDERS: never[] = []

const orderLink = (number: string) => `/pedidos?pedido=${encodeURIComponent(number)}`
const shortDay = (iso: string) => iso.split("-").reverse().slice(0, 2).map(Number).join("/")

/**
 * Hoy: primero lo que hay que resolver (entregas, faltantes, traslados, mínimos) y después cómo viene el día.
 * Cada renglón lleva a donde se resuelve.
 */
export default function Page() {
  // Con Reportes pero sin Pedidos llegan los pedidos, pero acá no se muestran: los enlaces irían a una pantalla cerrada.
  const allOrders = useData(getOrders)
  const orders = can("orders") ? allOrders : NO_ORDERS
  const allSellers = useData(getSellers)
  const sellerList = useMemo(() => withNoSeller(allSellers, orders, labels.noSeller), [allSellers, orders])
  const stores = useData(getStores)
  const products = useData(getProducts)
  const documents = useData(getDocuments)
  const { settings, users } = useData(getAccount)

  const sellers = useMemo(() => new Map(sellerList.map(s => [s.id, s])), [sellerList])
  const storeNames = useMemo(() => new Map(stores.map(s => [s.id, s.name])), [stores])
  const userNames = useMemo(() => new Map(users.map(u => [u.id, u.name.split(" ")[0]])), [users])
  const storeName = (id: string | null) => (id && storeNames.get(id)) || "—"
  const pending = useMemo(() => pendingOrders(orders), [orders])
  const offline = offlineSellers(sellerList)
  const due = useMemo(() => dueOrders(orders), [orders])
  const short = useMemo(() => orders.map(order => ({ order, missing: shortages(order, products) })).filter(o => o.missing.length), [orders, products])
  const low = useMemo(() => (can("stock") ? lowProducts(products, stores) : []), [products, stores])
  const transfers = documents.filter(d => d.type === "transfer" && (d.status === "pending" || d.status === "in_transit"))
  const trend = useMemo(() => salesTrend(orders, 14), [orders])
  const trendBySeller = useMemo(() => salesBySellerTrend(orders, sellerList, 14), [orders, sellerList])
  const buckets = useMemo(() => waitBuckets(orders, settings, copy.waiting.buckets), [orders, settings])
  const { today, yesterday } = useMemo(() => todayVsYesterday(orders, sellerList), [orders, sellerList])

  const hours = settings.waitThresholdHours
  const overdue = pending.filter(o => waitMinutes(o) >= hours * 60).length

  const s = copy.summary
  const parts = [
    due.length && plural(due.length, s.deliveries[0], s.deliveries[1]),
    short.length && plural(short.length, s.short[0], s.short[1]),
    overdue && `${plural(overdue, s.overdue[0], s.overdue[1])} ${fill(s.overdue[2], { hours })}`,
    offline.length && plural(offline.length, s.offline[0], s.offline[1]),
  ].filter(Boolean)

  const ready = stores.length > 0 && sellerList.length > 0 && products.length > 0
  const k = copy.kpis

  // Recién aprobado y sin ningún permiso: sin esto vería una pantalla vacía. Los permisos se leen al cargar la página.
  if (!MODULES.some(module => can(module))) {
    return (
      <>
        <PageHeader title={copy.title} description={formatLongDate(new Date())} />
        <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
          <EmptyState icon={KeyRound} title={copy.noAccess.title} description={copy.noAccess.description} action={{ label: copy.noAccess.action, onClick: () => window.location.reload() }} />
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={copy.title}
        description={orders.length ? `${formatLongDate(new Date())} · ${parts.length ? `${parts.join(", ")}.` : copy.nothingUrgent}` : formatLongDate(new Date())}
        actions={ready && can("orders", "edit") && <Button variant="primary" className="max-md:h-11" nativeButton={false} render={<Link to="/pedidos/nuevo" />}><Plus />{copy.new}</Button>}
      />
      <OfflineBanner offline={offline} />

      {(!ready || (can("orders") && !orders.length)) && (
        <div className="mb-4">
          <SetupCard
            steps={[
              { id: "store", done: stores.length > 0, to: "/configuracion?seccion=tiendas", adminOnly: true },
              { id: "seller", done: sellerList.length > 0, to: "/configuracion?seccion=vendedores", adminOnly: true },
              { id: "product", done: products.length > 0, to: "/stock?nuevo=1", allowed: can("stock", "edit") },
              { id: "stock", done: products.some(p => p.stock.some(x => x.onHand > 0)), to: "/documentos?nuevo=entry", allowed: can("documents", "edit") },
              { id: "order", done: orders.length > 0, to: "/pedidos/nuevo", allowed: can("orders", "edit") },
            ]}
          />
        </div>
      )}

      {orders.length > 0 && (
        <StatGrid className="mb-4 xl:grid-cols-4">
          <StatCard
            label={k.sales}
            value={today.sales}
            format="currency"
            change={percentChange(today.sales, yesterday.sales)}
            footnote={k.vsYesterday}
            chart={<AreaSparkline data={trend} dataKey="sales" color="var(--chart-total)" height={36} interactive={false} />}
            to="/pedidos?periodo=today"
            linkLabel={k.seeToday}
          />
          <StatCard
            label={k.orders}
            value={today.orders}
            change={percentChange(today.orders, yesterday.orders)}
            footnote={k.vsYesterday}
            chart={<LineSparkline data={trend} dataKey="orders" color="var(--chart-total)" height={36} interactive={false} />}
            to="/pedidos?periodo=today"
            linkLabel={k.seeToday}
          />
          <StatCard
            label={k.pending}
            value={pending.length}
            footnote={
              overdue
                ? <span className="font-medium text-delete-ink">{fill(k.overdue, { count: overdue, hours })}</span>
                : fill(k.noneOverdue, { hours })
            }
            to="/pedidos?estado=pending&orden=espera"
            linkLabel={k.seePending}
          />
          <StatCard label={k.short} value={short.length} footnote={short.length ? k.shortNote : k.noneShort} to="/pedidos?estado=shortage" linkLabel={k.seeShort} />
        </StatGrid>
      )}

      {/* Colas de trabajo: las vacías no ocupan lugar, y una sola en la última fila usa todo el ancho. */}
      <div className="grid gap-4 empty:hidden lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        <TaskCard
          title={copy.deliveries.title}
          to="/pedidos"
          linkLabel={copy.deliveries.link}
          items={due.map(({ order, late }) => ({
            id: order.number,
            to: orderLink(order.number),
            title: orderTitle(order),
            detail: (
              <>
                {late && <b className="font-medium text-delete-ink">{fill(copy.deliveries.late, { date: shortDay(order.deliveryDate!) })} · </b>}
                {[order.deliverySlot, order.deliveryMethod === "pickup" ? fill(copy.deliveries.pickup, { store: storeName(order.storeId) }) : order.customerAddress].filter(Boolean).join(" · ")}
              </>
            ),
            aside: <OrderStatusBadge status={order.status} />,
          }))}
        />
        <TaskCard
          title={copy.short.title}
          to="/pedidos?estado=shortage"
          linkLabel={copy.short.link}
          items={short.map(({ order, missing }) => ({
            id: order.number,
            to: orderLink(order.number),
            title: orderTitle(order),
            detail: fill(copy.short.missing, { store: storeName(order.storeId), items: missing.map(m => `${m.missing} × ${m.name}`).join(", ") }),
          }))}
        />
        <TaskCard
          title={copy.transfers.title}
          to="/documentos"
          linkLabel={copy.transfers.link}
          items={transfers.map(d => ({
            id: d.number,
            to: `/documentos?documento=${d.id}`,
            title: fill(copy.transfers.route, { from: storeName(d.fromStoreId), to: storeName(d.toStoreId) }),
            detail: `${d.number} · ${d.items.map(i => `${i.quantity} × ${itemLabel(i)}`).join(", ")}`,
            aside: <DocumentStatusBadge status={d.status} />,
          }))}
        />
        <TaskCard
          title={copy.low.title}
          to="/stock"
          linkLabel={copy.low.link}
          items={low.map(({ product, stores: at }) => ({
            id: product.sku,
            to: `/stock?articulo=${encodeURIComponent(product.sku)}`,
            title: product.name,
            detail: `${at.map(a => fill(copy.low.item, { store: a.store.name, count: a.available })).join(" · ")} (${fill(copy.low.minimum, { count: product.minStock })})`,
          }))}
        />
      </div>

      {pending.length > 0 && (
        <div className="mt-4 grid gap-4 lg:grid-cols-5">
          <OldestOrdersCard pending={pending} sellers={sellers} settings={settings} userNames={userNames} className="lg:col-span-3" />
          <WaitingCard data={buckets} hours={hours} className="lg:col-span-2" />
        </div>
      )}
      {trend.some(d => d.orders > 0) && (
        <>
          <StoreShareCard sellers={sellerList} orders={orders} className="mt-4" />
          {sellerList.length > MAX_SERIES
            ? <SalesBySellerCard data={trend} series={[{ id: "sales", label: copy.salesTrend.total, color: "var(--chart-total)" }]} className="mt-4" />
            : <SalesBySellerCard data={trendBySeller} series={sellerList.map(x => ({ id: x.id, label: x.name, color: sellerColor(x) }))} className="mt-4" />}
        </>
      )}
    </>
  )
}
