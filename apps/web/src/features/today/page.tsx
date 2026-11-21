import { useOrders } from "@/lib/order-edits"
import { useMemo } from "react"
import { getAccount, getAlerts, getCatalog, getSellers, useData } from "@/api"
import { AreaSparkline, LineSparkline } from "@/components/charts/sparkline"
import { PageHeader } from "@/components/domain/page-header"
import { StatCard, StatGrid } from "@/components/domain/stat-card"
import { formatCurrency, formatLongDate, plural } from "@/lib/format"
import { offlineSellers, openAlerts, pendingOrders, percentChange, waitMinutes } from "@/lib/metrics"
import { SalesBySellerCard, WaitingCard } from "./charts"
import copy from "./copy.json"
import { AlertsBySellerCard, OldestOrdersCard, PricesCard, StoreShareCard } from "./lists"
import { OfflineBanner } from "./offline-banner"
import { alertsBySeller, fill, priceStockGroups, salesBySellerTrend, salesTrend, todayVsYesterday, waitBuckets } from "./today-data"

/**
 * Hoy: el dashboard de entrada. Indicadores y gráficos para ver el día de un vistazo; cada tarjeta
 * lleva a la tabla con el detalle (Pedidos, Alertas, Vendedores) ya filtrada.
 */
export default function Page() {
  const orders = useOrders()
  const sellerList = useData(getSellers)
  const alerts = useData(getAlerts)
  const catalog = useData(getCatalog)
  const account = useData(getAccount)
  const settings = account.settings

  const sellers = useMemo(() => new Map(sellerList.map(s => [s.id, s])), [sellerList])
  const userNames = useMemo(() => new Map(account.users.map(u => [u.id, u.name.split(" ")[0]])), [account.users])
  const pending = useMemo(() => pendingOrders(orders), [orders])
  const offline = offlineSellers(sellerList)
  const open = openAlerts(alerts, settings)
  const groups = useMemo(() => priceStockGroups(alerts, sellers, settings, catalog), [alerts, sellers, settings, catalog])
  const bySeller = useMemo(() => alertsBySeller(alerts, sellerList, settings, catalog), [alerts, sellerList, settings, catalog])
  const trend = useMemo(() => salesTrend(orders, 14), [orders])
  const trendBySeller = useMemo(() => salesBySellerTrend(orders, sellerList, 14), [orders, sellerList])
  const buckets = useMemo(() => waitBuckets(orders, settings, copy.waiting.buckets), [orders, settings])
  const { today, yesterday } = useMemo(() => todayVsYesterday(orders, sellerList), [orders, sellerList])

  const overdue = pending.filter(o => waitMinutes(o) >= settings.waitThresholdHours * 60).length
  const critical = groups.reduce((n, g) => n + g.entries.length, 0)
  const hours = settings.waitThresholdHours

  const s = copy.summary
  const parts = [
    overdue && `${plural(overdue, s.overdue[0], s.overdue[1])} ${fill(s.overdue[2], { hours })}`,
    offline.length && plural(offline.length, s.offline[0], s.offline[1]),
    groups.length && `${plural(groups.length, s.misaligned[0], s.misaligned[1])} ${s.misaligned[2]}`,
  ].filter(Boolean)

  const k = copy.kpis
  return (
    <>
      <PageHeader title={copy.title} description={`${formatLongDate(new Date())} · ${parts.length ? `${parts.join(", ")}.` : copy.nothingUrgent}`} />
      <OfflineBanner offline={offline} />

      <StatGrid className="xl:grid-cols-4">
        <StatCard
          label={k.sales}
          value={formatCurrency(today.sales)}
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
        <StatCard
          label={k.alerts}
          value={open.length}
          footnote={fill(k.alertsNote, { critical, sellers: bySeller.length })}
          to="/alertas"
          linkLabel={k.seeAlerts}
        />
      </StatGrid>

      {/* Hoy por tienda y la cola por confirmar, lado a lado; debajo la evolución por tienda a todo el ancho. */}
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <StoreShareCard sellers={sellerList} orders={orders} className="lg:col-span-3" />
        <WaitingCard data={buckets} hours={hours} className="lg:col-span-2" />
      </div>
      <SalesBySellerCard data={trendBySeller} sellers={sellerList} className="mt-4" />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <OldestOrdersCard pending={pending} sellers={sellers} settings={settings} userNames={userNames} />
        <AlertsBySellerCard data={bySeller} catalog={catalog} />
        <PricesCard groups={groups} openCount={open.length} className="lg:col-span-2" />
      </div>
    </>
  )
}
