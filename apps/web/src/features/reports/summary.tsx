import { useMemo } from "react"
import { Link } from "react-router"
import { ChartColumn, Download, TriangleAlert } from "lucide-react"
import { RollingNumber } from "@/components/domain/rolling-number"
import type { Order, Seller } from "@/api/types"
import { Bar } from "@/components/charts/bar"
import { BarChart } from "@/components/charts/bar-chart"
import { BarXAxis } from "@/components/charts/bar-x-axis"
import { Grid } from "@/components/charts/grid"
import { HeatmapCells, HeatmapChart, HeatmapLegend, HeatmapTooltip, HeatmapXAxis, HeatmapYAxis } from "@/components/charts/heatmap"
import { ChartTooltip } from "@/components/charts/tooltip"
import { DataTableColumnHeader } from "@/components/data-table/column-header"
import { DataTable, type DataTableColumn } from "@/components/data-table/data-table"
import { BarList, type BarListItem } from "@/components/domain/bar-list"
import { ChartLegend, ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { Section } from "@/components/domain/page-header"
import { SellerName, sellerColor } from "@/components/domain/seller-avatar"
import { StatCard, Change, StatGrid } from "@/components/domain/stat-card"
import { MissingValue } from "@/components/domain/status-badges"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import labels from "@/data/labels.json"
import { fill, formatCurrency, formatLastRead, formatPercent, plural } from "@/lib/format"
import { getStats, pendingOrders, percentChange, PERIOD_DAYS, type Period, type Summary } from "@/lib/metrics"
import { NO_SELLER, sellerIdOf } from "@/lib/no-seller"
import copy from "./copy.json"
import { addDays, heatmapColumns, isoDate, weekdayShort, type ReportData } from "./report-data"

export type Measure = "sales" | "orders"

const pct = (n: number, of: number) => (of ? (n / of) * 100 : 0)
const cancelRate = (s: Summary) => pct(s.cancelled, s.orders)

interface SummaryProps {
  orders: Order[]
  sellers: Seller[]
  period: Period
  measure: Measure
  onMeasure: (m: Measure) => void
  data: ReportData
  onExport: () => void
}

/** Resumen: indicadores, ventas por vendedor, mapa de calor, pedidos por día y tabla por vendedor. */
export function SummaryView({ orders, sellers, period, measure, onMeasure, data, onExport }: SummaryProps) {
  const total = useMemo(() => getStats(orders, null, period), [orders, period])
  const previous = useMemo(() => getStats(orders, null, period, true), [orders, period])
  const rows = useMemo(
    () => sellers.map(seller => ({ seller, stats: getStats(orders, seller.id, period), previous: getStats(orders, seller.id, period, true), pending: pendingOrders(orders).filter(o => sellerIdOf(o) === seller.id).length })),
    [orders, sellers, period],
  )
  const offline = sellers.filter(s => s.connection !== "ok")
  const k = copy.kpis
  const vs = `${k.vs} ${labels.previousPeriod[period]}`
  const toOrders = `/pedidos?periodo=${period}`

  return (
    <div className="flex flex-col gap-4">
      {offline.length > 0 && (
        <Alert variant="warning" className="px-4 py-3">
          <TriangleAlert />
          <AlertDescription>
            {offline.map(s => fill(copy.incompleteNote, { name: s.name, when: formatLastRead(s.minutesSinceRead) })).join(" ")}
          </AlertDescription>
        </Alert>
      )}

      <StatGrid className="xl:grid-cols-4">
        <StatCard label={k.sales} value={total.sales} format="currency" change={percentChange(total.sales, previous.sales)} footnote={vs} to={toOrders} linkLabel={k.seeOrders} />
        <StatCard label={k.orders} value={total.orders} change={percentChange(total.orders, previous.orders)} footnote={vs} to={toOrders} linkLabel={k.seeOrders} />
        <StatCard
          label={k.ticket}
          value={total.orders ? total.averageTicket : "—"}
          format="currency"
          change={percentChange(total.averageTicket, previous.averageTicket)}
          footnote={vs}
          to={toOrders}
          linkLabel={k.seeOrders}
        />
        <StatCard
          label={k.cancelled}
          value={<><RollingNumber value={total.cancelled} /> <em className="text-sm font-normal text-muted-foreground not-italic">{k.of} {total.orders}</em></>}
          change={percentChange(cancelRate(total), cancelRate(previous))}
          lowerIsBetter
          footnote={fill(k.wentFrom, { from: formatPercent(cancelRate(previous)), to: formatPercent(cancelRate(total)) })}
          to={`${toOrders}&estado=cancelled`}
          linkLabel={k.seeCancelled}
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <BySellerCard rows={rows} total={total} period={period} measure={measure} onMeasure={onMeasure} />
        <HeatmapCard data={data} period={period} />
        <PerDayCard orders={orders} sellers={sellers} period={period} data={data} className="lg:col-span-2" />
      </div>

      <Section
        title={copy.table.title}
        actions={<Button variant="outline" size="sm" onClick={onExport}><Download data-icon="inline-start" />{copy.export}</Button>}
        className="mt-4"
      >
        <SellerTable rows={rows} total={total} period={period} />
        <p className="text-[0.8125rem] text-muted-foreground">{copy.salesNote}</p>
      </Section>
    </div>
  )
}

interface Row { seller: Seller; stats: Summary; previous: Summary; pending: number }

/* ---------- Ventas (o pedidos) por vendedor ---------- */
function BySellerCard({ rows, total, period, measure, onMeasure }: { rows: Row[]; total: Summary; period: Period; measure: Measure; onMeasure: (m: Measure) => void }) {
  const t = copy.bySeller
  const sorted = [...rows].sort((a, b) => (measure === "sales" ? b.stats.sales - a.stats.sales : b.stats.orders - a.stats.orders))
  const items: BarListItem[] = sorted.map(({ seller, stats }) => ({
    id: seller.id,
    label: <SellerName seller={seller} />,
    value: measure === "sales" ? formatCurrency(stats.sales) : stats.orders,
    segments: [{ value: measure === "sales" ? stats.sales : stats.orders, color: sellerColor(seller), label: seller.name }],
    to: `/pedidos?periodo=${period}&vendedor=${seller.id}`,
    tooltip: fill(t.tooltip, {
      sales: formatCurrency(stats.sales),
      orders: plural(stats.orders, copy.perDay.tooltipOrders[0], copy.perDay.tooltipOrders[1]),
      share: formatPercent(pct(stats.sales, total.sales)),
    }),
    note: seller.connection !== "ok" ? copy.incomplete : undefined,
  }))
  const measureToggle = (
    <ToggleGroup variant="outline" size="sm" spacing={0} value={[measure]} onValueChange={v => { if (v[0]) onMeasure(v[0] as Measure) }} aria-label={t.measureLabel}>
      <ToggleGroupItem value="sales">{t.sales}</ToggleGroupItem>
      <ToggleGroupItem value="orders">{t.orders}</ToggleGroupItem>
    </ToggleGroup>
  )
  return (
    <ContentCard
      title={fill(t.title, { measure: measure === "sales" ? t.sales : t.orders })}
      description={`${labels.period[period]} · ${t.description}`}
      headerAction={measureToggle}
      to={`/pedidos?periodo=${period}`}
      linkLabel={t.link}
    >
      {total.orders ? <BarList items={items} /> : <NoSales period={period} />}
    </ContentCard>
  )
}

/** Período sin ventas: se ofrece ampliarlo. */
function NoSales({ period }: { period: Period }) {
  const e = copy.empty.noSales
  return (
    <EmptyState
      size="sm"
      icon={ChartColumn}
      title={e.title}
      description={e.description}
      action={period === "d30" ? undefined : { label: e.action, to: "/reportes?periodo=d30" }}
    />
  )
}

/* ---------- Mapa de calor ---------- */
function HeatmapCard({ data, period }: { data: ReportData; period: Period }) {
  const t = copy.heatmap
  const { columns, byDate } = useMemo(() => heatmapColumns(data), [data])
  const label = (_count: number, date: Date) => {
    const cell = byDate.get(isoDate(date))
    if (!cell) return t.noData
    if (!cell.orders) return t.noSales
    return fill(t.tooltip, { sales: formatCurrency(cell.sales), orders: plural(cell.orders, copy.perDay.tooltipOrders[0], copy.perDay.tooltipOrders[1]) })
  }
  return (
    <ContentCard
      title={t.title}
      description={t.description}
      to={`/pedidos?periodo=${period === "today" ? "d7" : period}`}
      linkLabel={t.link}
      bodyClassName="max-h-none"
      legend={<HeatmapLegend lessLabel={t.less} moreLabel={t.more} align="start" />}
    >
      <div className="mx-auto max-w-sm"><HeatmapChart data={columns} weekStartDay={1} animationDuration={700} layout="fill" aspectRatio={`${columns.length + 2} / 8.6`} margin={{ top: 24, right: 4, bottom: 4, left: 32 }} gap={3}>
        <HeatmapXAxis />
        <HeatmapYAxis tickFilter="all" labelFormat="initial" />
        <HeatmapCells cornerRadius={3} />
        <HeatmapTooltip formatLabel={label} />
      </HeatmapChart></div>
    </ContentCard>
  )
}

/* ---------- Pedidos por día, apilados por vendedor ---------- */
function PerDayCard({ orders, sellers, period, data, className }: { orders: Order[]; sellers: Seller[]; period: Period; data: ReportData; className?: string }) {
  const t = copy.perDay
  const days = period === "today" ? 7 : PERIOD_DAYS[period][1]
  // Hay 5 colores de vendedor: con más, los apilados no se distinguen y se dibuja el total.
  const parts = useMemo(
    () => (sellers.length > 5
      ? [{ id: "total", label: t.total, color: "var(--chart-total)", count: (ago: number) => data.total(ago).orders }]
      : sellers.map(s => ({ id: s.id, label: s.name, color: sellerColor(s), count: (ago: number) => data.cell(ago, s.id).orders }))),
    [sellers, data, t.total],
  )
  const series = useMemo(() => Array.from({ length: days }, (_, k) => {
    const ago = days - 1 - k
    const date = addDays(data.today, -ago)
    const label = days > 10 ? `${date.getDate()}/${date.getMonth() + 1}` : `${weekdayShort(date)} ${date.getDate()}`
    return { label, ...Object.fromEntries(parts.map(p => [p.id, p.count(ago)])) }
  }), [days, data, parts])
  const hasOrders = useMemo(() => orders.some(o => data.ago(o.createdAt) < days), [orders, data, days])
  return (
    <ContentCard
      title={t.title}
      description={fill(parts.length > 1 ? t.description : t.descriptionTotal, { days })}
      to={`/pedidos?periodo=${period === "today" ? "d7" : period}`}
      linkLabel={t.link}
      className={className}
      bodyClassName="max-h-none"
      legend={parts.length > 1 && <ChartLegend items={parts} />}
    >
      {hasOrders ? (
        <BarChart data={series} xDataKey="label" stacked stackGap={1} aspectRatio="2.6 / 1" margin={{ top: 12, right: 4, bottom: 32, left: 4 }} barGap={days > 10 ? 0.25 : 0.35}>
          <Grid horizontal />
          {parts.map(p => <Bar key={p.id} dataKey={p.id} fill={p.color} lineCap={2} minBarHeight={0} />)}
          <BarXAxis maxLabels={{ base: 6, sm: 10, lg: 15 }} />
          <ChartTooltip
            showDatePill={false}
            rows={p => {
              const rows = parts.map(s => ({ color: s.color, label: s.label, value: Number(p[s.id] ?? 0) }))
              return rows.length === 1 ? rows : [...rows, { color: "transparent", label: t.total, value: rows.reduce((n, r) => n + r.value, 0) }]
            }}
          />
        </BarChart>
      ) : (
        <NoSales period={period} />
      )}
    </ContentCard>
  )
}

/* ---------- Tabla por vendedor ---------- */
function SellerTable({ rows, total, period }: { rows: Row[]; total: Summary; period: Period }) {
  const t = copy.table
  const columns: DataTableColumn<Row>[] = [
    {
      id: "seller",
      accessorFn: r => r.seller.name,
      meta: { className: "whitespace-nowrap" },
      header: ({ column }) => <DataTableColumnHeader column={column} title={t.seller} />,
      cell: ({ row }) => {
        const { seller } = row.original
        return (
          <span className="inline-flex items-center gap-2">
            <SellerName seller={seller} />
            {seller.id !== NO_SELLER && (
              <Button variant="link" size="sm" className="h-auto px-0 text-[0.8125rem]" nativeButton={false} render={<Link to={`/vendedores/${seller.id}`} />}>
                {t.openSeller}
              </Button>
            )}
            {seller.connection !== "ok" && (
              <Tooltip>
                <TooltipTrigger render={<Badge variant="error" className="cursor-help" />}>{copy.incomplete}</TooltipTrigger>
                <TooltipContent>{fill(t.noData, { when: formatLastRead(seller.minutesSinceRead) })}</TooltipContent>
              </Tooltip>
            )}
          </span>
        )
      },
    },
    numeric("sales", t.sales, r => r.stats.sales, r => formatCurrency(r.stats.sales)),
    numeric("change", t.change, r => percentChange(r.stats.sales, r.previous.sales) ?? -Infinity, r => <span className="inline-flex justify-end"><Change value={percentChange(r.stats.sales, r.previous.sales)} /></span>),
    numeric("share", t.share, r => pct(r.stats.sales, total.sales), r => (total.sales ? formatPercent(pct(r.stats.sales, total.sales)) : "—")),
    numeric("orders", t.orders, r => r.stats.orders, r => r.stats.orders),
    numeric("ticket", t.ticket, r => r.stats.averageTicket, r => (r.stats.orders ? formatCurrency(r.stats.averageTicket) : "—")),
    numeric("cancelled", t.cancelled, r => cancelRate(r.stats), r =>
      r.stats.orders ? <>{r.stats.cancelled} {copy.kpis.of} {r.stats.orders} <span className="text-muted-foreground">{formatPercent(cancelRate(r.stats))}</span></> : "—"),
    numeric("pending", t.pending, r => r.pending, r => (r.seller.connection === "ok" ? r.pending : <MissingValue seller={r.seller} />)),
  ]
  return (
    <DataTable
      label={t.label}
      columns={columns}
      data={rows}
      compact
      initialSorting={[{ id: "sales", desc: true }]}
      empty={<NoSales period={period} />}
    />
  )
}

function numeric(id: string, title: string, value: (r: Row) => number, cell: (r: Row) => React.ReactNode): DataTableColumn<Row> {
  return {
    id,
    accessorFn: value,
    sortDescFirst: true,
    meta: { className: "text-right whitespace-nowrap tabular-nums" },
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} numeric />,
    cell: ({ row }) => cell(row.original),
  }
}
