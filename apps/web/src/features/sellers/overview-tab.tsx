import { Link } from "react-router"
import { ChevronRight, PackageSearch } from "lucide-react"
import type { Alert, Catalog, Order, Seller, Settings } from "@/api/types"
import { Bar } from "@/components/charts/bar"
import { BarChart } from "@/components/charts/bar-chart"
import { BarXAxis } from "@/components/charts/bar-x-axis"
import { Grid } from "@/components/charts/grid"
import { AreaSparkline, LineSparkline } from "@/components/charts/sparkline"
import { ChartTooltip } from "@/components/charts/tooltip"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { sellerColor } from "@/components/domain/seller-avatar"
import { StatCard, StatGrid } from "@/components/domain/stat-card"
import { MissingValue, WaitChip } from "@/components/domain/status-badges"
import { Badge } from "@/components/ui/badge"
import labels from "@/data/labels.json"
import { formatCurrency, formatPercent, formatShortDate, plural } from "@/lib/format"
import { dailySeries, getStats, pendingOrders, percentChange, severity, summarize, type Period } from "@/lib/metrics"
import copy from "./copy.json"
import { OfflineEmpty } from "./offline-empty"
import { chartDays, fill, orderLink, ordersLink, sellerAlerts } from "./sellers-data"

const rowClass = "-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"

interface OverviewProps {
  seller: Seller
  orders: Order[]
  alerts: Alert[]
  settings: Settings
  catalog: Catalog
  period: Period
}

/** Resumen: indicadores del período, pedidos por día y lo que hay que resolver. */
export function OverviewTab({ seller, orders, alerts, settings, catalog, period }: OverviewProps) {
  const t = copy.overview
  const ok = seller.connection === "ok"
  // Una tienda sin conexión no tiene lectura de hoy: ahí un 0 sería falso.
  const unknown = !ok && period === "today"
  const show = (value: React.ReactNode) => (unknown ? <MissingValue seller={seller} /> : value)

  const own = orders.filter(o => o.sellerId === seller.id)
  const stats = getStats(orders, seller.id, period)
  const previous = getStats(orders, seller.id, period, true)
  const total = getStats(orders, null, period).sales
  const against = fill(t.against, { previous: labels.previousPeriod[period] })
  const days = chartDays(period)
  const sales = dailySeries(own, days, l => summarize(l).sales)
  const counts = dailySeries(own, days, l => l.length)
  const perDay = sales.map((d, i) => ({ date: d.date, sales: d.value, orders: counts[i].value }))
  const color = sellerColor(seller)

  const pending = pendingOrders(own)
  const open = sellerAlerts(alerts, settings, seller.id)
  const critical = open.filter(a => severity(a, settings, catalog.fields) === 1).length
  const base = `/vendedores/${seller.id}`
  const latest = [...own].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 4)
  const pendingText = plural(pending.length, t.toSolve.pending, t.toSolve.pendingMany)

  return (
    <div className="flex flex-col gap-4">
      <StatGrid className="xl:grid-cols-5">
        <StatCard
          label={t.sales}
          value={show(formatCurrency(stats.sales))}
          change={unknown ? undefined : percentChange(stats.sales, previous.sales)}
          footnote={unknown ? undefined : against}
          chart={unknown ? undefined : <AreaSparkline data={perDay} dataKey="sales" color={color} height={36} interactive={false} />}
          to={ordersLink(period, seller.id)}
          linkLabel={t.seePeriod}
        />
        <StatCard
          label={t.orders}
          value={show(stats.orders)}
          change={unknown ? undefined : percentChange(stats.orders, previous.orders)}
          footnote={unknown ? undefined : against}
          chart={unknown ? undefined : <LineSparkline data={perDay} dataKey="orders" color={color} height={36} interactive={false} />}
          to={ordersLink(period, seller.id)}
          linkLabel={t.seePeriod}
        />
        <StatCard
          label={t.ticket}
          value={unknown ? show(0) : stats.orders ? formatCurrency(stats.averageTicket) : "—"}
          change={unknown ? undefined : percentChange(stats.averageTicket, previous.averageTicket)}
          footnote={unknown ? undefined : against}
          to={ordersLink(period, seller.id)}
          linkLabel={t.seePeriod}
        />
        <StatCard
          label={t.cancelled}
          value={
            unknown ? show(0) : (
              <>
                {stats.cancelled} <span className="text-sm font-normal text-muted-foreground">{fill(t.cancelledOf, { total: stats.orders })}</span>
              </>
            )
          }
          footnote={!unknown && stats.orders ? formatPercent((stats.cancelled / stats.orders) * 100) : undefined}
          to={ordersLink(period, seller.id) + "&estado=cancelled"}
          linkLabel={t.seeCancelled}
        />
        <StatCard label={t.share} value={total ? formatPercent((stats.sales / total) * 100) : "—"} footnote={t.shareNote} to={"/reportes?periodo=" + period} linkLabel={t.seeReports} />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-3">
        <ContentCard
          title={t.perDay.title}
          description={fill(t.perDay.description, { days })}
          to={ordersLink(period, seller.id)}
          linkLabel={t.perDay.link}
          className="lg:col-span-2"
          bodyClassName="max-h-none"
        >
          <BarChart data={perDay} xDataKey="date" aspectRatio="1.7 / 1" margin={{ top: 12, right: 4, bottom: 32, left: 4 }} barGap={0.3}>
            <Grid horizontal />
            <Bar dataKey="orders" fill={color} lineCap={4} minBarHeight={0} />
            <BarXAxis />
            <ChartTooltip
              rows={p => [
                { color, label: t.perDay.orders, value: Number(p.orders ?? 0) },
                { color: "transparent", label: t.perDay.sales, value: formatCurrency(Number(p.sales ?? 0)) },
              ]}
            />
          </BarChart>
        </ContentCard>

        <div className="flex flex-col gap-4">
          <ContentCard title={t.toSolve.title} to={`/pedidos?estado=pending&vendedor=${seller.id}`} linkLabel={t.toSolve.pendingLink}>
            <ul className="flex flex-col">
              <li>
                <Link to={`${base}/pedidos?periodo=${period}`} className={rowClass}>
                  <span className="min-w-0 flex-1 text-sm">{pending.length ? (ok ? pendingText : `${pendingText} ${t.toSolve.pendingOffline}`) : ok ? t.toSolve.none : t.toSolve.unknown}</span>
                  {pending.length > 0 && <WaitChip order={pending[0]} settings={settings} />}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
              <li>
                <Link to={`${base}/catalogo?periodo=${period}`} className={rowClass}>
                  <span className="min-w-0 flex-1 text-sm">{open.length ? plural(open.length, t.toSolve.catalog, t.toSolve.catalogMany) : t.toSolve.catalogOk}</span>
                  {critical > 0 && <Badge variant="warning">{fill(t.toSolve.critical, { count: critical })}</Badge>}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            </ul>
          </ContentCard>

          <ContentCard title={t.latest.title} to={ordersLink(period, seller.id)} linkLabel={t.latest.link}>
            {latest.length ? (
              <ul className="flex flex-col">
                {latest.map(order => (
                  <li key={order.number}>
                    <Link to={orderLink(order.number, period, seller.id)} className={rowClass}>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium">
                          <span className="font-mono text-[0.8125rem] text-muted-foreground">{order.number}</span> {order.customerName}
                        </span>
                        <span className="text-xs text-muted-foreground">{formatShortDate(order.createdAt)}</span>
                      </span>
                      <span className="shrink-0 text-sm tabular-nums">{formatCurrency(order.total)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : ok ? (
              <EmptyState size="sm" icon={PackageSearch} title={t.latest.empty} description={t.latest.emptyDescription} />
            ) : (
              <OfflineEmpty seller={seller} />
            )}
          </ContentCard>
        </div>
      </div>
    </div>
  )
}
