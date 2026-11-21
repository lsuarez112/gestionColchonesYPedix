import { Area } from "@/components/charts/area"
import { AreaChart } from "@/components/charts/area-chart"
import { Bar } from "@/components/charts/bar"
import { BarChart } from "@/components/charts/bar-chart"
import { BarXAxis } from "@/components/charts/bar-x-axis"
import { Grid } from "@/components/charts/grid"
import { ChartTooltip } from "@/components/charts/tooltip"
import { XAxis } from "@/components/charts/x-axis"
import type { Seller } from "@/api/types"
import { ChartLegend, ContentCard } from "@/components/domain/content-card"
import { sellerColor } from "@/components/domain/seller-avatar"
import { formatCurrency, plural } from "@/lib/format"
import copy from "./copy.json"
import { fill } from "./today-data"

const WITHIN = "var(--muted-foreground)"
const LATE = "var(--delete)"

/**
 * Una área por tienda, superpuestas (no apiladas: se compara la forma de cada una, no la suma).
 * El color es el del vendedor; con varias series, leyenda siempre. El total del día va en el tooltip.
 */
export function SalesBySellerCard({ data, sellers, className }: { data: Record<string, Date | number>[]; sellers: Seller[]; className?: string }) {
  const t = copy.salesTrend
  return (
    <ContentCard
      title={t.title}
      description={t.description}
      to="/pedidos?periodo=d30"
      linkLabel={t.link}
      className={className}
      bodyClassName="max-h-none"
      legend={<ChartLegend items={sellers.map(s => ({ label: s.name, color: sellerColor(s) }))} />}
    >
      <AreaChart data={data} xDataKey="date" aspectRatio="auto" className="h-56 sm:h-64 lg:h-72" margin={{ top: 12, right: 12, bottom: 32, left: 12 }}>
        <Grid horizontal />
        {sellers.map(s => (
          <Area key={s.id} dataKey={s.id} fill={sellerColor(s)} stroke={sellerColor(s)} fillOpacity={0.14} />
        ))}
        <XAxis />
        <ChartTooltip
          rows={p => [
            ...sellers.map(s => ({ color: sellerColor(s), label: s.name, value: formatCurrency(Number(p[s.id] ?? 0)) })),
            { color: "transparent", label: t.total, value: formatCurrency(sellers.reduce((n, s) => n + Number(p[s.id] ?? 0), 0)) },
          ]}
        />
      </AreaChart>
    </ContentCard>
  )
}

/** Espera de los por confirmar. El color es de estado (pasó el límite), con su rótulo en la leyenda. */
export function WaitingCard({ data, hours, className }: { data: { bucket: string; within: number; late: number }[]; hours: number; className?: string }) {
  const t = copy.waiting
  const late = fill(t.late, { hours })
  return (
    <ContentCard
      title={t.title}
      description={t.description}
      to="/pedidos?estado=pending&orden=espera"
      linkLabel={t.link}
      className={className}
      bodyClassName="max-h-none"
      legend={<ChartLegend items={[{ label: t.within, color: WITHIN }, { label: late, color: LATE }]} />}
    >
      <BarChart data={data} xDataKey="bucket" stacked aspectRatio="1.5 / 1" margin={{ top: 12, right: 4, bottom: 32, left: 4 }} barGap={0.35}>
        <Grid horizontal />
        <Bar dataKey="within" fill={WITHIN} lineCap={4} minBarHeight={0} />
        <Bar dataKey="late" fill={LATE} lineCap={4} minBarHeight={0} />
        <BarXAxis showAllLabels />
        {/* Sin la píldora del eje: corta "> 1 día"; el título del tooltip ya nombra el tramo. */}
        <ChartTooltip
          showDatePill={false}
          rows={p => {
            const within = Number(p.within ?? 0)
            const over = Number(p.late ?? 0)
            const rows = [
              { color: WITHIN, label: t.within, value: plural(within, t.orders[0], t.orders[1]) },
              { color: LATE, label: late, value: plural(over, t.orders[0], t.orders[1]) },
            ]
            // Solo los tramos con pedidos; si no hay ninguno, "Dentro del límite: 0 pedidos".
            const shown = rows.filter((_, i) => [within, over][i] > 0)
            return shown.length ? shown : rows.slice(0, 1)
          }}
        />
      </BarChart>
    </ContentCard>
  )
}
