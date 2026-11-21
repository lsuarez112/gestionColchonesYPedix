import { useOrders } from "@/lib/order-edits"
import { getSellers, useData } from "@/api"
import { Section } from "@/components/domain/page-header"
import { SellerDot, sellerColor } from "@/components/domain/seller-avatar"
import { Area } from "@/components/charts/area"
import { AreaChart } from "@/components/charts/area-chart"
import { Bar } from "@/components/charts/bar"
import { BarChart } from "@/components/charts/bar-chart"
import { BarXAxis } from "@/components/charts/bar-x-axis"
import { Grid } from "@/components/charts/grid"
import { ChartTooltip } from "@/components/charts/tooltip"
import { XAxis } from "@/components/charts/x-axis"
import { Card } from "@/components/ui/card"
import { daysAgo, formatCurrency, startOfDay } from "@/lib/format"
import { dailySeries, summarize } from "@/lib/metrics"
import copy from "./copy.json"

const DAY = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric" })

export function ChartsSection() {
  const c = copy.charts
  const sellers = useData(getSellers)
  const orders = useOrders()

  // Pedidos por día y por vendedor, últimos 7 días (del más viejo a hoy).
  const days = Array.from({ length: 7 }, (_, k) => {
    const ago = 6 - k
    const date = startOfDay(new Date())
    date.setDate(date.getDate() - ago)
    const row: Record<string, unknown> = { day: DAY.format(date).replace(".", "") }
    for (const s of sellers) row[s.id] = orders.filter(o => o.sellerId === s.id && daysAgo(o.createdAt) === ago).length
    return row
  })

  const sales = dailySeries(orders, 30, l => summarize(l).sales).map(d => ({ date: d.date, sales: d.value }))

  return (
    <Section title={c.title} description={c.description}>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-3 p-5">
          <div>
            <h3 className="text-sm font-medium">{c.perDay}</h3>
            <p className="text-[0.8125rem] text-muted-foreground">{c.perDayHint}</p>
          </div>
          <BarChart data={days} xDataKey="day" stacked aspectRatio="2 / 1" margin={{ top: 16, right: 8, bottom: 32, left: 8 }}>
            <Grid horizontal />
            {sellers.map(s => (
              <Bar key={s.id} dataKey={s.id} fill={sellerColor(s)} lineCap={3} stackGap={2} />
            ))}
            <BarXAxis />
            <ChartTooltip rows={point => sellers.map(s => ({ color: sellerColor(s), label: s.name, value: Number(point[s.id] ?? 0) }))} />
          </BarChart>
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {sellers.map(s => (
              <li key={s.id} className="inline-flex items-center gap-1.5">
                <SellerDot seller={s} />
                {s.name}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="gap-3 p-5">
          <h3 className="text-sm font-medium">{c.sales}</h3>
          <AreaChart data={sales} xDataKey="date" aspectRatio="2 / 1" margin={{ top: 16, right: 16, bottom: 32, left: 16 }}>
            <Grid horizontal />
            <Area dataKey="sales" fill="var(--chart-total)" />
            <XAxis />
            <ChartTooltip rows={point => [{ color: "var(--chart-total)", label: c.salesLabel, value: formatCurrency(Number(point.sales ?? 0)) }]} />
          </AreaChart>
        </Card>
      </div>
    </Section>
  )
}
