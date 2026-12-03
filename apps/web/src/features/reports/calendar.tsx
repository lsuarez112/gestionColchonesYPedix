import { useMemo } from "react"
import { useNavigate } from "react-router"
import { CalendarX, ChevronLeft, ChevronRight } from "lucide-react"
import { getProducts, useData } from "@/api"
import type { Order, Seller, Settings } from "@/api/types"
import { DataTableColumnHeader } from "@/components/data-table/column-header"
import { DataTable, type DataTableColumn } from "@/components/data-table/data-table"
import { ChartLegend, ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { Section } from "@/components/domain/page-header"
import { SellerDot, SellerName, sellerColor } from "@/components/domain/seller-avatar"
import { MissingValue } from "@/components/domain/status-badges"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { createOrderColumns, HIDDEN_ORDER_COLUMNS } from "@/features/orders/columns"
import { fill, formatCurrency, formatCurrencyCompact, plural } from "@/lib/format"
import { summarize } from "@/lib/metrics"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { addDays, formatDayMonthLong, formatMonthYear, formatWeekdayLong, isMissingToday, mondayOf, weekdayShort, type Cell, type ReportData } from "./report-data"

export type CalendarView = "month" | "week" | "day"
const c = copy.calendar
const ordersLabel = (n: number) => plural(n, c.orders[0], c.orders[1])

interface CalendarProps {
  orders: Order[]
  sellers: Seller[]
  settings: Settings
  data: ReportData
  view: CalendarView
  reference: Date
  onChange: (view: CalendarView, reference: Date) => void
}

/** Calendario con tres vistas (mes, semana, día). Los controles y el resumen del rango van arriba de todas. */
export function CalendarView({ orders, sellers, settings, data, view, reference, onChange }: CalendarProps) {
  const monday = mondayOf(reference)
  const monthStart = new Date(reference.getFullYear(), reference.getMonth(), 1)
  const days = view === "month" ? new Date(reference.getFullYear(), reference.getMonth() + 1, 0).getDate() : view === "week" ? 7 : 1
  const total = data.range(view === "month" ? monthStart : view === "week" ? monday : reference, days)
  const title =
    view === "month" ? formatMonthYear(reference)
      : view === "week" ? fill(c.weekTitle, { from: String(monday.getDate()), to: formatDayMonthLong(addDays(monday, 6)) })
      : formatWeekdayLong(reference)

  const move = (dir: -1 | 1) =>
    onChange(view, view === "month" ? new Date(reference.getFullYear(), reference.getMonth() + dir, 1) : addDays(reference, dir * (view === "week" ? 7 : 1)))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
            {fill(c.summary, { orders: ordersLabel(total.orders), sales: formatCurrency(total.sales) })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="group" aria-label={c.moveLabel} className="inline-flex items-center gap-1">
            <Button variant="outline" size="icon" className="max-md:size-11" onClick={() => move(-1)} aria-label={c.previous}><ChevronLeft /></Button>
            <Button variant="outline" className="max-md:h-11" onClick={() => onChange(view, data.today)}>{c.today}</Button>
            <Button variant="outline" size="icon" className="max-md:size-11" onClick={() => move(1)} aria-label={c.next}><ChevronRight /></Button>
          </span>
          <ToggleGroup variant="outline" spacing={0} value={[view]} onValueChange={v => { if (v[0]) onChange(v[0] as CalendarView, reference) }} aria-label={c.viewLabel}>
            <ToggleGroupItem value="month" className="max-md:h-11">{c.views.month}</ToggleGroupItem>
            <ToggleGroupItem value="week" className="max-md:h-11">{c.views.week}</ToggleGroupItem>
            <ToggleGroupItem value="day" className="max-md:h-11">{c.views.day}</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {view === "month" && <MonthGrid sellers={sellers} data={data} reference={reference} total={total} onOpenDay={d => onChange("day", d)} />}
      {view === "week" && <WeekCards sellers={sellers} data={data} monday={monday} total={total} onOpenDay={d => onChange("day", d)} />}
      {view === "day" && <DayDetail orders={orders} sellers={sellers} settings={settings} data={data} date={reference} />}

      <p className="text-[0.8125rem] text-muted-foreground">
        {view === "month" ? `${c.monthHelp} ` : view === "week" ? `${c.weekHelp} ` : ""}
        {fill(c.dataNote, { days: data.dataDays })}
      </p>
    </div>
  )
}

/** Barra apilada con la parte de cada vendedor. */
function Stack({ sellers, data, ago, width }: { sellers: Seller[]; data: ReportData; ago: number; width: number }) {
  return (
    <span className="flex h-1.5 gap-px overflow-hidden rounded-[2px]" style={{ width: `${width}%` }} aria-hidden="true">
      {sellers.map(s => {
        const n = data.cell(ago, s.id).orders
        return n ? <i key={s.id} className="h-full bg-(--c)" style={{ flexGrow: n, flexBasis: 0, "--c": sellerColor(s) } as React.CSSProperties} /> : null
      })}
    </span>
  )
}

/* ---------- Mes ---------- */
function MonthGrid({ sellers, data, reference, total, onOpenDay }: { sellers: Seller[]; data: ReportData; reference: Date; total: Cell; onOpenDay: (d: Date) => void }) {
  const first = new Date(reference.getFullYear(), reference.getMonth(), 1)
  const last = new Date(reference.getFullYear(), reference.getMonth() + 1, 0)
  const start = mondayOf(first)
  const weeks = Math.ceil((Math.round((addDays(last, 1).getTime() - start.getTime()) / 864e5)) / 7)
  const dates = Array.from({ length: weeks * 7 }, (_, k) => addDays(start, k))
  const max = Math.max(1, ...dates.filter(data.hasData).map(d => data.total(data.ago(d)).orders))
  return (
    <ContentCard
      title={c.monthCard}
      legend={sellers.length > 1 ? <ChartLegend items={sellers.map(s => ({ label: s.name, color: sellerColor(s) }))} /> : undefined}
      bodyClassName="max-h-none"
    >
      {total.orders === 0 && <EmptyState size="sm" icon={CalendarX} title={copy.empty.noOrdersMonth.title} description={copy.empty.noOrdersMonth.description} />}
      <div className={cn("grid grid-cols-7 gap-1 sm:gap-1.5", total.orders === 0 && "hidden")} role="grid">
        {c.weekdays.map(w => <div key={w} className="pb-1 text-center text-xs text-muted-foreground">{w}</div>)}
        {dates.map(date => {
          const ago = data.ago(date)
          const outside = date.getMonth() !== reference.getMonth()
          const isToday = ago === 0
          const base = cn("flex min-h-16 flex-col items-start gap-0.5 rounded-lg p-1.5 text-left sm:min-h-24 sm:p-2", outside && "opacity-45", isToday && "ring-2 ring-primary/60")
          if (!data.hasData(date)) {
            return <div key={+date} className={cn(base, "bg-muted/30")}><span className="text-xs tabular-nums text-muted-foreground">{date.getDate()}</span></div>
          }
          const t = data.total(ago)
          const tip = sellers.map(s => `${s.name}: ${isMissingToday(s, ago) ? c.noDataDay : data.cell(ago, s.id).orders}`)
          return (
            <Tooltip key={+date}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => onOpenDay(date)}
                    aria-label={`${formatWeekdayLong(date)}: ${ordersLabel(t.orders)}. ${c.seeDay}`}
                    className={cn(base, "bg-muted/60 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50")}
                  />
                }
              >
                <span className="text-xs tabular-nums text-muted-foreground">{date.getDate()}</span>
                <span className="text-sm leading-none"><b className="font-semibold tabular-nums">{t.orders}</b><small className="hidden text-xs text-muted-foreground sm:inline"> {t.orders === 1 ? c.orders[0] : c.orders[1]}</small></span>
                <small className="hidden text-xs tabular-nums text-muted-foreground sm:block">{t.orders ? formatCurrencyCompact(t.sales) : ""}</small>
                <span className="mt-auto flex w-full"><Stack sellers={sellers} data={data} ago={ago} width={(t.orders / max) * 100} /></span>
              </TooltipTrigger>
              <TooltipContent>{tip.map(l => <span key={l} className="block">{l}</span>)}</TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </ContentCard>
  )
}

/* ---------- Semana: una tarjeta por vendedor (más una con el total) ---------- */
function WeekCards({ sellers, data, monday, total, onOpenDay }: { sellers: Seller[]; data: ReportData; monday: Date; total: Cell; onOpenDay: (d: Date) => void }) {
  const dates = Array.from({ length: 7 }, (_, k) => addDays(monday, k))
  if (total.orders === 0)
    return <EmptyState size="sm" icon={CalendarX} title={copy.empty.noOrdersWeek.title} description={copy.empty.noOrdersWeek.description} />
  const cells = (seller: Seller | null) => dates.map(d => (data.hasData(d) ? (seller ? data.cell(data.ago(d), seller.id) : data.total(data.ago(d))) : null))
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {[null, ...sellers].map(seller => {
        const list = cells(seller)
        const sum = list.reduce<Cell>((t, x) => (x ? { orders: t.orders + x.orders, sales: t.sales + x.sales } : t), { orders: 0, sales: 0 })
        return (
          <ContentCard
            key={seller?.id ?? "all"}
            title={seller ? <SellerName seller={seller} /> : c.allSellers}
            description={`${ordersLabel(sum.orders)}${sum.orders ? ` · ${formatCurrency(sum.sales)}` : ""}`}
            to={`/pedidos?periodo=d30${seller ? `&vendedor=${seller.id}` : ""}`}
            linkLabel={c.link}
            bodyClassName="max-h-none"
          >
            <ul className="grid grid-cols-7 gap-1">
              {dates.map((date, k) => {
                const cell = list[k]
                const label = formatWeekdayLong(date)
                const head = <span className="text-xs text-muted-foreground tabular-nums" aria-hidden="true">{weekdayShort(date).slice(0, 3)} {date.getDate()}</span>
                const base = cn("flex min-h-16 w-full flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5", data.ago(date) === 0 && "ring-2 ring-primary/60")
                if (!cell)
                  return <li key={+date}><div className={cn(base, "bg-muted/30")}>{head}<span className="sr-only">{label}: {c.noDataDay}</span></div></li>
                return (
                  <li key={+date}>
                    <button type="button" onClick={() => onOpenDay(date)} className={cn(base, "bg-muted/60 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50")}>
                      {head}
                      <b className="text-sm font-semibold tabular-nums" aria-hidden="true">{cell.orders || "—"}</b>
                      <small className="text-[0.625rem] whitespace-nowrap tabular-nums text-muted-foreground" aria-hidden="true">{cell.orders ? formatCurrencyCompact(cell.sales) : " "}</small>
                      <span className="sr-only">{label}: {ordersLabel(cell.orders)}{cell.orders ? `, ${formatCurrency(cell.sales)}` : ""}. {c.seeDay}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </ContentCard>
        )
      })}
    </div>
  )
}

/* ---------- Día ---------- */
interface DayRow { seller: Seller; orders: number; sales: number; averageTicket: number; pending: number; missing: boolean }

function DayDetail({ orders, sellers, settings, data, date }: { orders: Order[]; sellers: Seller[]; settings: Settings; data: ReportData; date: Date }) {
  const navigate = useNavigate()
  const products = useData(getProducts)
  const ago = data.ago(date)
  const ofDay = useMemo(() => orders.filter(o => data.ago(o.createdAt) === ago), [orders, data, ago])
  const rows: DayRow[] = useMemo(() => sellers.map(seller => {
    const r = summarize(ofDay.filter(o => o.sellerId === seller.id))
    return { seller, orders: r.orders, sales: r.sales, averageTicket: r.averageTicket, pending: r.pending, missing: isMissingToday(seller, ago) }
  }), [sellers, ofDay, ago])
  const columns = useMemo(
    () => createOrderColumns({ sellers, settings, products, onOpen: o => navigate(`/pedidos?pedido=${encodeURIComponent(o.number)}`) }),
    [sellers, settings, products, navigate],
  )
  if (!data.hasData(date) || ofDay.length === 0) {
    const e = data.hasData(date) ? copy.empty.noOrdersDay : copy.calendar.empty
    return <EmptyState size="sm" icon={CalendarX} title={e.title} description={fill(e.description, { days: data.dataDays })} />
  }
  const d = c.day
  const num = (id: string, title: string, value: (r: DayRow) => number, cell: (r: DayRow) => React.ReactNode): DataTableColumn<DayRow> => ({
    id,
    accessorFn: value,
    sortDescFirst: true,
    meta: { title, className: "text-right whitespace-nowrap tabular-nums" },
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} numeric />,
    cell: ({ row }) => (row.original.missing ? <MissingValue seller={row.original.seller} /> : cell(row.original)),
  })
  const dayColumns: DataTableColumn<DayRow>[] = [
    {
      id: "seller",
      accessorFn: r => r.seller.name,
      enableHiding: false,
      meta: { title: d.seller, className: "whitespace-nowrap" },
      header: ({ column }) => <DataTableColumnHeader column={column} title={d.seller} />,
      cell: ({ row }) => <span className="inline-flex items-center gap-2"><SellerDot seller={row.original.seller} />{row.original.seller.name}</span>,
    },
    num("orders", d.orders, r => r.orders, r => r.orders),
    num("sales", d.sales, r => r.sales, r => formatCurrency(r.sales)),
    num("ticket", d.ticket, r => r.averageTicket, r => (r.orders ? formatCurrency(r.averageTicket) : "—")),
    num("pending", d.pending, r => r.pending, r => r.pending),
  ]
  return (
    <div className="flex flex-col gap-4">
      <DataTable label={c.dayTable} columns={dayColumns} data={rows} compact initialSorting={[{ id: "sales", desc: true }]} />
      <Section title={c.dayOrders} className="mt-2">
        <DataTable label={c.dayOrdersLabel} columns={columns} data={ofDay} initialHidden={HIDDEN_ORDER_COLUMNS} initialSorting={[{ id: "createdAt", desc: true }]} onRowClick={o => navigate(`/pedidos?pedido=${encodeURIComponent(o.number)}`)} />
      </Section>
    </div>
  )
}
