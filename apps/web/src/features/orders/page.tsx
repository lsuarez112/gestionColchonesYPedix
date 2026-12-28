import { useEffect, useMemo, useState } from "react"
import { Navigate, useNavigate, useNavigationType, useSearchParams } from "react-router"
import { FilterX, PackageCheck, Plus, ReceiptText, SearchX, SlidersHorizontal } from "lucide-react"
import { getAccount, getOrders, getProducts, getSellers, useData } from "@/api"
import type { Order } from "@/api/types"
import { DataTable, type DataTableInstance } from "@/components/data-table/data-table"
import { EmptyState } from "@/components/domain/empty-state"
import { Choice } from "@/components/domain/form-fields"
import { PageHeader } from "@/components/domain/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import labels from "@/data/labels.json"
import { useIsMobile } from "@/hooks/use-mobile"
import { fill, formatCurrency, plural } from "@/lib/format"
import { summarize, type Period } from "@/lib/metrics"
import { withNoSeller } from "@/lib/no-seller"
import { shortages } from "@/lib/stock"
import { createOrderColumns, HIDDEN_ORDER_COLUMNS } from "./columns"
import copy from "./copy.json"
import { OrderSearch, sellerOptions, sortOptions, statusOptions } from "./filter-controls"
import { OrderCards } from "./order-cards"
import { OrderDialog } from "./order-dialog"
import { ALL, editLink, filterOrders, newOrderLink, listMemory, sortOrders, STATUS_FILTERS, usesPeriod, ORDER_MODES, type OrderMode, type OrderSort, type StatusFilter } from "./order-utils"
import { PedixInbox } from "./pedix-inbox"
import { can } from "@/lib/permissions"

const PERIODS = Object.keys(labels.period) as Period[]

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
  const orders = useData(getOrders)
  const products = useData(getProducts)
  const sellers = useData(getSellers)
  const { settings } = useData(getAccount)
  const isMobile = useIsMobile()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()

  // Al volver atrás (de editar un pedido) se recupera la lista como estaba.
  const [back] = useState(useNavigationType() === "POP" ? listMemory.view : undefined)
  // Arranca en lo que falta hacer. Otras pantallas enlazan con ?estado=, ?periodo=today|d7|d30 (todos los estados),
  // ?vendedor=<id> y ?orden=espera.
  const presetStatus = STATUS_FILTERS.find(s => s === params.get("estado"))
  const presetPeriod = PERIODS.find(p => p === params.get("periodo"))
  const filterSellers = useMemo(() => withNoSeller(sellers, orders, labels.noSeller), [sellers, orders])
  const presetSeller = filterSellers.find(s => s.id === params.get("vendedor"))?.id
  const [period, setPeriod] = useState<Period>(back?.period ?? presetPeriod ?? "d30")
  const [sellerId, setSellerId] = useState(back?.sellerId ?? presetSeller ?? ALL)
  const [status, setStatus] = useState<StatusFilter>(back?.status ?? presetStatus ?? (presetPeriod ? ALL : "open"))
  const [query, setQuery] = useState(back?.query ?? "")
  const [sort, setSort] = useState<OrderSort>(back?.sort ?? (params.get("orden") === "espera" ? "wait" : "recent"))
  const [filtersOpen, setFiltersOpen] = useState(false)
  useEffect(() => { listMemory.view = { period, sellerId, status, query, sort } }, [period, sellerId, status, query, sort])

  const bySeller = useMemo(() => new Map(sellers.map(s => [s.id, s])), [sellers])
  const short = useMemo(() => new Set(orders.filter(o => shortages(o, products).length).map(o => o.id)), [orders, products])
  const visible = useMemo(
    () => filterOrders(orders, { period, sellerId, status, query, short }),
    [orders, period, sellerId, status, query, short],
  )
  const sortedForCards = useMemo(() => sortOrders(visible, sort), [visible, sort])

  // El detalle vive en la URL: ?pedido=%230384, y ver=remito abre el remito.
  const openNumber = params.get("pedido")
  const editable = can("orders", "edit")
  // Lo recién guardado se ve enseguida, sin esperar la relectura.
  const [fresh, setFresh] = useState(listMemory.saved)
  const openOrder = (fresh && fresh.readWith === orders && fresh.order.number === openNumber ? fresh.order : orders.find(o => o.number === openNumber)) ?? null
  const go = (key: "pedido" | null, value = "1", replace = false) =>
    setParams(prev => {
      const next = new URLSearchParams(prev)
      next.delete("pedido")
      next.delete("ver")
      if (key) next.set(key, value)
      return next
    }, { replace })
  const setMode = (mode: OrderMode) =>
    setParams(prev => {
      const next = new URLSearchParams(prev)
      if (mode === "ver") next.delete("ver")
      else next.set("ver", mode)
      return next
    }, { replace: true })
  const open = (order: Order) => go("pedido", order.number)
  const create = () => navigate(newOrderLink)
  const saved = (order: Order) => {
    setFresh({ order, readWith: orders })
  }

  const columns = useMemo(
    () => createOrderColumns({ sellers, settings, products, onOpen: open }),
    // `open` solo depende de setParams, que es estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sellers, settings, products],
  )

  // Los enlaces de antes (?ver=editar) siguen andando.
  if (openOrder && params.get("ver") === "editar" && editable) return <Navigate to={editLink(openOrder.id)} replace />
  // Enlaces viejos: el alta era ?nuevo=1 y ahora es su propia página.
  if (params.has("nuevo") && editable) return <Navigate to={newOrderLink} replace />

  const activeFilters = Number(sellerId !== ALL) + Number(status !== "open") + Number(sort !== "recent")
  const clear = () => { setSellerId(ALL); setStatus("open"); setSort("recent") }
  // Vacío por filtros: la acción limpia también la búsqueda (el período se deja, es la vista elegida).
  const filtered = query !== "" || sellerId !== ALL || status !== "open"
  const emptyState = !orders.length ? (
    <EmptyState icon={ReceiptText} title={copy.empty.noneTitle} description={copy.empty.noneDescription} action={editable ? { label: copy.new, icon: Plus, onClick: create } : undefined} />
  ) : !filtered ? (
    <EmptyState size="sm" tone="success" icon={PackageCheck} title={copy.empty.openTitle} description={copy.empty.openDescription} action={{ label: copy.empty.seeAll, onClick: () => setStatus(ALL) }} />
  ) : (
    <EmptyState
      size="sm"
      icon={SearchX}
      title={copy.empty.title}
      description={copy.empty.description}
      action={{ label: copy.empty.clear, icon: FilterX, onClick: () => { clear(); setQuery("") } }}
    />
  )

  const stats = summarize(visible)
  const visibleShort = visible.filter(o => short.has(o.id)).length
  const summary = [
    plural(stats.orders, copy.summary.orders[0], copy.summary.orders[1]),
    `${formatCurrency(stats.sales)} ${copy.summary.sales}`,
    ...(stats.pending ? [`${stats.pending} ${copy.summary.pending}`] : []),
    ...(visibleShort ? [`${visibleShort} ${copy.summary.short}`] : []),
  ].join(" · ")

  const periodToggle = usesPeriod(status) && (
    <ToggleGroup
      variant="outline"
      spacing={0}
      value={[period]}
      onValueChange={v => { if (v[0]) setPeriod(v[0] as Period) }}
      aria-label={copy.periodLabel}
    >
      {PERIODS.map(p => <ToggleGroupItem key={p} value={p} className="max-md:h-11 max-md:flex-1">{labels.period[p]}</ToggleGroupItem>)}
    </ToggleGroup>
  )

  const filterSelects = (className?: string, sortValue: OrderSort | "" = sort, onSort: (v: OrderSort) => void = setSort) => (
    <>
      <Choice label={copy.sellerLabel} value={sellerId} onChange={setSellerId} options={sellerOptions(filterSellers)} className={className} />
      <Choice label={copy.statusLabel} value={status} onChange={v => setStatus(v as StatusFilter)} options={statusOptions} className={className} />
      <Choice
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
      <PageHeader title={copy.title} description={summary} actions={<>{periodToggle}{editable && <Button variant="primary" className="max-md:hidden" onClick={create}><Plus />{copy.new}</Button>}</>} />

      {openNumber && !openOrder && <p role="status" className="mb-4 rounded-lg bg-warning-soft px-3 py-2.5 text-sm text-warning-ink">{fill(copy.notFound, { number: openNumber })}</p>}

      <PedixInbox />

      {isMobile ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <OrderSearch value={query} onChange={setQuery} className="min-w-0 flex-1" />
            <Button variant="outline" className="h-11" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal />
              {copy.mobile.filters}
              {activeFilters > 0 && <Badge variant="neutral" className="tabular-nums">{activeFilters}</Badge>}
            </Button>
          </div>
          <OrderCards
            orders={sortedForCards}
            sellers={sellers}
            settings={settings}
            products={products}
            onOpen={open}
            empty={emptyState}
          />
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetContent side="bottom" className="rounded-t-2xl" showCloseButton={false}>
              <SheetHeader><SheetTitle>{copy.mobile.filtersTitle}</SheetTitle></SheetHeader>
              <div className="flex flex-col gap-3 px-4 [&_[data-slot=select-trigger]]:h-11 [&_[data-slot=select-trigger]]:w-full">
                {filterSelects("w-full")}
              </div>
              <SheetFooter className="flex-row justify-between">
                <Button variant="ghost" className="h-11" onClick={clear}>{copy.mobile.clear}</Button>
                <SheetClose render={<Button variant="primary" className="h-11" />}>{copy.mobile.apply}</SheetClose>
              </SheetFooter>
            </SheetContent>
          </Sheet>
          {/* Al alcance del pulgar, por encima de la barra inferior. */}
          {editable && (
            <Button variant="primary" className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 h-12 rounded-full px-5 shadow-raised" onClick={create}>
              <Plus />{copy.new}
            </Button>
          )}
        </div>
      ) : (
        <DataTable
          label={copy.title}
          columns={columns}
          data={visible}
          initialSorting={SORTING[sort]}
          hidden={HIDDEN_ORDER_COLUMNS}
          onRowClick={open}
          empty={emptyState}
          filters={(table: DataTableInstance<Order>) => (
            <>
              <OrderSearch value={query} onChange={setQuery} />
              {filterSelects(
                undefined,
                sortOfTable(table.state.sorting),
                v => { table.setSorting(SORTING[v]); setSort(v) },
              )}
            </>
          )}
        />
      )}

      <OrderDialog open={openOrder} mode={ORDER_MODES.find(m => m === params.get("ver")) ?? "ver"} onMode={setMode} sellers={bySeller} onSaved={saved} onClose={() => go(null)} />
    </>
  )
}
