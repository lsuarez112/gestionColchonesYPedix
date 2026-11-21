import { useOrders } from "@/lib/order-edits"
import { useMemo, useState } from "react"
import { useSearchParams } from "react-router"
import { FilterX, SearchX, SlidersHorizontal } from "lucide-react"
import { toast } from "@/lib/toast"
import { CURRENT_USER_ID, getCatalog, getAccount, getSellers, useData } from "@/api"
import type { Order } from "@/api/types"
import { DataTable, type DataTableInstance } from "@/components/data-table/data-table"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import labels from "@/data/labels.json"
import { useIsMobile } from "@/hooks/use-mobile"
import { formatCurrency, plural } from "@/lib/format"
import { getStats, type Period } from "@/lib/metrics"
import { createOrderColumns, HIDDEN_ORDER_COLUMNS } from "./columns"
import copy from "./copy.json"
import { FilterSelect, OrderSearch, sellerOptions, sortOptions, statusOptions } from "./filter-controls"
import { OrderCards } from "./order-cards"
import { OrderDialog } from "./order-dialog"
import { ALL, filterOrders, sortOrders, STATUSES, type OrderSort, type StatusFilter } from "./order-utils"

const PERIODS = Object.keys(labels.period) as Period[]
const PAGE = 10

type SortingState = { id: string; desc: boolean }[]
const SORTING: Record<OrderSort, SortingState> = {
  recent: [{ id: "createdAt", desc: true }],
  oldest: [{ id: "createdAt", desc: false }],
  wait: [{ id: "wait", desc: true }],
}
/** Qué opción del select corresponde al orden actual de la tabla ("" si ordenó una columna). */
function sortOfTable(sorting: SortingState): OrderSort | "" {
  const [first] = sorting
  if (sorting.length !== 1) return ""
  return (Object.keys(SORTING) as OrderSort[]).find(k => SORTING[k][0].id === first.id && SORTING[k][0].desc === first.desc) ?? ""
}

export default function Page() {
  const orders = useOrders()
  const sellers = useData(getSellers)
  const { settings, users } = useData(getAccount)
  const catalog = useData(getCatalog)
  const isMobile = useIsMobile()
  const [params, setParams] = useSearchParams()

  // ?estado=pending (desde Hoy) arranca con el filtro puesto; los por confirmar se ven con cualquier fecha, así que abre 30 días.
  // El dashboard de Hoy también enlaza con ?periodo=today|d7|d30, ?vendedor=<id> y ?orden=espera.
  const presetStatus = STATUSES.find(s => s === params.get("estado"))
  const presetPeriod = PERIODS.find(p => p === params.get("periodo"))
  const presetSeller = sellers.find(s => s.id === params.get("vendedor"))?.id
  const [period, setPeriod] = useState<Period>(presetPeriod ?? (presetStatus ? "d30" : "d7"))
  const [sellerId, setSellerId] = useState(presetSeller ?? ALL)
  const [status, setStatus] = useState<StatusFilter>(presetStatus ?? ALL)
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<OrderSort>(params.get("orden") === "espera" ? "wait" : "recent")
  const [shown, setShown] = useState(PAGE)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [claims, setClaims] = useState<Record<string, string | null>>({})

  const bySeller = useMemo(() => new Map(sellers.map(s => [s.id, s])), [sellers])
  const stats = useMemo(() => getStats(orders, null, period), [orders, period])
  const visible = useMemo(
    () => filterOrders(orders, { period, sellerId, status, query }),
    [orders, period, sellerId, status, query],
  )
  const sortedForCards = useMemo(() => sortOrders(visible, sort), [visible, sort])

  // El detalle vive en la URL: ?pedido=%230384
  const openNumber = params.get("pedido")
  const openOrder = orders.find(o => o.number === openNumber) ?? null
  const open = (order: Order) => setParams(prev => { const next = new URLSearchParams(prev); next.set("pedido", order.number); return next })
  const close = () => setParams(prev => { const next = new URLSearchParams(prev); next.delete("pedido"); return next })
  const claimedBy = (order: Order) => (order.number in claims ? claims[order.number] : order.claimedBy)
  const toggleClaim = (order: Order) => {
    const mine = claimedBy(order) === CURRENT_USER_ID
    setClaims(prev => ({ ...prev, [order.number]: mine ? null : CURRENT_USER_ID }))
    toast(mine ? copy.detail.releaseToast : copy.detail.claimToast, { description: order.number })
  }

  const columns = useMemo(
    () => createOrderColumns({ sellers, settings, onOpen: open }),
    // `open` solo depende de setParams, que es estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sellers, settings],
  )

  const change = <T,>(set: (v: T) => void) => (value: T) => { set(value); setShown(PAGE) }
  const activeFilters = Number(sellerId !== ALL) + Number(status !== ALL) + Number(sort !== "recent")
  const clear = () => { setSellerId(ALL); setStatus(ALL); setSort("recent"); setShown(PAGE) }
  // Vacío por filtros: la acción limpia también la búsqueda (el período se deja, es la vista elegida).
  const emptyState = (
    <EmptyState
      size="sm"
      icon={SearchX}
      title={copy.empty.title}
      description={copy.empty.description}
      action={{ label: copy.empty.clear, icon: FilterX, onClick: () => { clear(); setQuery("") } }}
    />
  )

  const summary = [
    plural(stats.orders, copy.summary.orders[0], copy.summary.orders[1]),
    `${formatCurrency(stats.sales)} ${copy.summary.sales}`,
    ...(stats.pending ? [`${stats.pending} ${copy.summary.pending}`] : []),
  ].join(" · ")

  const periodToggle = (
    <ToggleGroup
      variant="outline"
      spacing={0}
      value={[period]}
      onValueChange={v => { if (v[0]) change(setPeriod)(v[0] as Period) }}
      aria-label={copy.periodLabel}
    >
      {PERIODS.map(p => <ToggleGroupItem key={p} value={p}>{labels.period[p]}</ToggleGroupItem>)}
    </ToggleGroup>
  )

  const filterSelects = (className?: string, sortValue: OrderSort | "" = sort, onSort: (v: OrderSort) => void = change(setSort)) => (
    <>
      <FilterSelect label={copy.sellerLabel} value={sellerId} onChange={change(setSellerId)} options={sellerOptions(sellers)} className={className} />
      <FilterSelect label={copy.statusLabel} value={status} onChange={v => change(setStatus)(v as StatusFilter)} options={statusOptions} className={className} />
      <FilterSelect
        label={copy.orderLabel}
        value={sortValue}
        onChange={v => onSort(v as OrderSort)}
        options={sortValue ? sortOptions : [{ value: "", label: copy.sortedByColumn }, ...sortOptions]}
        className={className}
      />
    </>
  )

  return (
    <>
      <PageHeader title={copy.title} description={summary} actions={periodToggle} />

      {isMobile ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <OrderSearch value={query} onChange={change(setQuery)} className="min-w-0 flex-1" />
            <Button variant="outline" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal />
              {copy.mobile.filters}
              {activeFilters > 0 && <Badge variant="neutral" className="tabular-nums">{activeFilters}</Badge>}
            </Button>
          </div>
          <OrderCards
            orders={sortedForCards}
            sellers={sellers}
            settings={settings}
            pageSize={PAGE}
            shown={shown}
            onShowMore={() => setShown(n => n + PAGE)}
            onOpen={open}
            empty={emptyState}
          />
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetContent side="bottom" className="rounded-t-2xl" showCloseButton={false}>
              <SheetHeader><SheetTitle>{copy.mobile.filtersTitle}</SheetTitle></SheetHeader>
              <div className="flex flex-col gap-3 px-4 [&_[data-slot=select-trigger]]:h-10 [&_[data-slot=select-trigger]]:w-full">
                {filterSelects("w-full")}
              </div>
              <SheetFooter className="flex-row justify-between">
                <Button variant="ghost" onClick={clear}>{copy.mobile.clear}</Button>
                <SheetClose render={<Button variant="primary" />}>{copy.mobile.apply}</SheetClose>
              </SheetFooter>
            </SheetContent>
          </Sheet>
        </div>
      ) : (
        <DataTable
          label={copy.title}
          columns={columns}
          data={visible}
          initialSorting={SORTING.recent}
          initialHidden={HIDDEN_ORDER_COLUMNS}
          onRowClick={open}
          empty={emptyState}
          filters={(table: DataTableInstance<Order>) => (
            <>
              <OrderSearch value={query} onChange={change(setQuery)} className="w-full sm:w-64" />
              {filterSelects(
                undefined,
                sortOfTable(table.state.sorting),
                v => { table.setSorting(SORTING[v]); setSort(v) },
              )}
            </>
          )}
        />
      )}

      <p className="mt-4 text-[0.8125rem] text-muted-foreground">{copy.readOnlyNote}</p>

      <OrderDialog
        order={openOrder}
        seller={openOrder ? bySeller.get(openOrder.sellerId) : undefined}
        settings={settings}
        users={users}
        catalog={catalog}
        currentUserId={CURRENT_USER_ID}
        claimedBy={openOrder ? claimedBy(openOrder) : null}
        onToggleClaim={() => openOrder && toggleClaim(openOrder)}
        onClose={close}
      />
    </>
  )
}
