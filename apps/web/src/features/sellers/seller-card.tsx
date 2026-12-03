import type { Order, Seller } from "@/api/types"
import { AreaSparkline } from "@/components/charts/sparkline"
import { Change } from "@/components/domain/stat-card"
import { ContentCard } from "@/components/domain/content-card"
import { SellerAvatar, sellerColor } from "@/components/domain/seller-avatar"
import { ConnectionBadge, MissingValue } from "@/components/domain/status-badges"
import { Clock, Store } from "lucide-react"
import labels from "@/data/labels.json"
import { fill, formatCurrency, formatLastRead, formatPercent } from "@/lib/format"
import { dailySeries, getStats, pendingOrders, percentChange, summarize, type Period } from "@/lib/metrics"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { chartDays } from "./sellers-data"

/** Tarjeta de un vendedor: ventas con su sparkline, cifras del día y tiendas asignadas. */
export function SellerCard({ seller, orders, period, total, stores }: {
  seller: Seller
  orders: Order[]
  period: Period
  /** Ventas de todos en el período, para "Parte del total". */
  total: number
  /** Tiendas de las que saca la mercadería. */
  stores: string
}) {
  const t = copy.card
  const ok = seller.connection === "ok"
  const stats = getStats(orders, seller.id, period)
  const previous = getStats(orders, seller.id, period, true)
  const today = getStats(orders, seller.id, "today")
  const pending = pendingOrders(orders).filter(o => o.sellerId === seller.id)
  const days = chartDays(period)
  const series = dailySeries(orders.filter(o => o.sellerId === seller.id), days, l => summarize(l).sales).map(d => ({ date: d.date, sales: d.value }))
  const figure = (value: number) => (ok ? value : <MissingValue seller={seller} />)

  return (
    <ContentCard
      title={
        <span className="flex items-center gap-3">
          <SellerAvatar seller={seller} className="size-9" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{seller.name}</span>
            <span className="text-[0.8125rem] font-normal text-muted-foreground">{seller.zone}</span>
          </span>
        </span>
      }
      to={`/vendedores/${seller.id}?periodo=${period}`}
      linkLabel={t.open}
      className={cn(!ok && "ring-delete/40")}
    >
      <div className="flex flex-col gap-4">
        {!ok && <ConnectionBadge seller={seller} />}

        <div className="flex flex-col gap-1">
          <span className="text-[0.8125rem] text-muted-foreground">{fill(t.sales, { period: labels.period[period].toLowerCase() })}</span>
          <div className="flex items-end justify-between gap-3">
            <b className="text-2xl font-semibold tracking-tight whitespace-nowrap tabular-nums">{formatCurrency(stats.sales)}</b>
            <div className="max-w-28 min-w-12 flex-1" role="img" aria-label={fill(t.salesChart, { days })}>
              <AreaSparkline data={series} dataKey="sales" color={sellerColor(seller)} height={36} interactive={false} />
            </div>
          </div>
          <span className="text-xs text-muted-foreground">
            <Change value={percentChange(stats.sales, previous.sales)} />{previous.sales > 0 && ` ${fill(t.against, { previous: labels.previousPeriod[period] })}`}
          </span>
        </div>

        <dl className="grid grid-cols-3 gap-2 border-t pt-3">
          <Figure label={t.share} value={total ? formatPercent((stats.sales / total) * 100) : "—"} />
          <Figure label={t.ordersToday} value={figure(today.orders)} />
          <Figure label={t.pending} value={figure(pending.length)} />
        </dl>

        {!ok && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-delete-ink">
            <Clock className="size-3.5" aria-hidden="true" />
            {fill(t.noData, { when: formatLastRead(seller.minutesSinceRead) })}
          </p>
        )}
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Store className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {fill(t.stores, { stores })}
        </p>
      </div>
    </ContentCard>
  )
}

function Figure({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-semibold tabular-nums">{value}</dd>
    </div>
  )
}
