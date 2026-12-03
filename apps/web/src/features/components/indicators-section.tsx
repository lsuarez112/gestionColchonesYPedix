import { Section } from "@/components/domain/page-header"
import { getOrders, useData } from "@/api"
import { StatCard } from "@/components/domain/stat-card"
import { AreaSparkline, LineSparkline } from "@/components/charts/sparkline"
import { formatCurrency } from "@/lib/format"
import { dailySeries, getStats, percentChange, summarize } from "@/lib/metrics"
import copy from "./copy.json"

export function IndicatorsSection() {
  const i = copy.indicators
  const orders = useData(getOrders)
  const now = getStats(orders, null, "d7")
  const before = getStats(orders, null, "d7", true)
  const salesSeries = dailySeries(orders, 7, l => summarize(l).sales)
  const ordersSeries = dailySeries(orders, 7, l => l.length)
  const ticketSeries = dailySeries(orders, 7, l => summarize(l).averageTicket)
  const cancelledSeries = dailySeries(orders, 7, l => summarize(l).cancelled)

  return (
    <Section title={i.title} description={i.description}>
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          label={i.sales}
          value={formatCurrency(now.sales)}
          change={percentChange(now.sales, before.sales)}
          footnote={i.footnote}
          chart={<AreaSparkline data={salesSeries} dataKey="value" color="var(--chart-total)" height={36} />}
        />
        <StatCard
          label={i.orders}
          value={now.orders}
          change={percentChange(now.orders, before.orders)}
          footnote={i.footnote}
          chart={<LineSparkline data={ordersSeries} dataKey="value" color="var(--chart-total)" height={36} />}
        />
        <StatCard
          label={i.ticket}
          value={formatCurrency(now.averageTicket)}
          change={percentChange(now.averageTicket, before.averageTicket)}
          footnote={i.footnote}
          chart={<LineSparkline data={ticketSeries} dataKey="value" color="var(--chart-total)" height={36} />}
        />
        <StatCard
          label={i.cancelled}
          value={now.cancelled}
          change={percentChange(now.cancelled, before.cancelled)}
          lowerIsBetter
          footnote={i.footnote}
          chart={<LineSparkline data={cancelledSeries} dataKey="value" color="var(--chart-total)" height={36} />}
        />
      </div>
    </Section>
  )
}
