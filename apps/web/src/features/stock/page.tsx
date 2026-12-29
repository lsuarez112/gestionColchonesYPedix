import { useMemo, useState } from "react"
import { useSearchParams } from "react-router"
import { PackagePlus, Plus, SearchX, Tags } from "lucide-react"
import { getProducts, getStores, useData, useDataRefresh, type Product } from "@/api"
import { DataTableColumnHeader } from "@/components/data-table/column-header"
import { DataTable, type DataTableColumn } from "@/components/data-table/data-table"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { SearchField } from "@/components/domain/search-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useIsMobile } from "@/hooks/use-mobile"
import { findProduct } from "@/lib/codes"
import { formatCurrency, plural } from "@/lib/format"
import { useMyStore } from "@/lib/my-store"
import { can, canSeePrices } from "@/lib/permissions"
import { stockOf } from "@/lib/stock"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { Choice } from "@/components/domain/form-fields"
import type { DraftItem } from "./item-editor"
import { LabelsPanel } from "./labels"
import { movementsCache, prefetchMovements } from "./movements"
import { PanelDialog, PanelFooter, PanelHeader } from "./panel-dialog"
import { ProductForm } from "./product-form"
import { availableColor, ProductPanel } from "./product-panel"
import { searchProducts, stockProblem } from "./stock-utils"

const ALL = "all"
type Filter = keyof typeof copy.filters
type Row = Product & ReturnType<typeof stockOf> & ReturnType<typeof stockProblem>

export default function Page() {
  const products = useData(getProducts)
  const allStores = useData(getStores)
  const stores = useMemo(() => allStores.filter(s => s.active), [allStores])
  const { refreshing } = useDataRefresh()
  const [myStore, setMyStore] = useMyStore()
  const isMobile = useIsMobile()
  const [params, setParams] = useSearchParams()

  const [everyStore, setEveryStore] = useState(false)
  const [filter, setFilter] = useState<Filter>("all")
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState(false)
  const [labelItems, setLabelItems] = useState<DraftItem[] | null>(null)
  /** Recién guardado: se muestra aunque la lista todavía se esté releyendo. */
  const [saved, setSaved] = useState<Product | null>(null)

  const storeId = everyStore ? null : myStore
  const { rows, groups } = useMemo(() => {
    const scope = storeId ? [storeId] : stores.map(s => s.id)
    const rows: Row[] = products
      .map(p => ({ ...p, ...stockOf(p, storeId), ...stockProblem(p, scope) }))
      .sort((a, b) => b.missing - a.missing || Number(b.low) - Number(a.low) || a.name.localeCompare(b.name, "es"))
    const groups: Record<Filter, Row[]> = {
      all: rows.filter(p => p.active || p.missing),
      short: rows.filter(p => p.missing),
      low: rows.filter(p => p.low && !p.missing),
      inactive: rows.filter(p => !p.active),
    }
    return { rows, groups }
  }, [products, stores, storeId])
  /** Con una tienda elegida, lo que falta en las demás no se ve en la lista. */
  const elsewhere = storeId ? products.filter(p => stockProblem(p, stores.map(s => s.id).filter(id => id !== storeId)).missing).length : 0
  // Buscando, aparece también lo dado de baja.
  const visible = useMemo(() => searchProducts(query.trim() && filter === "all" ? rows : groups[filter], query), [rows, groups, filter, query])

  // El detalle vive en la URL: ?articulo=SKU (o código de fábrica). Alta: ?nuevo=1&codigo=…
  const code = params.get("articulo")
  const opened = code ? (findProduct(products, code) ?? (saved?.sku === code ? saved : undefined)) : undefined
  const open = (product: Product) => {
    movementsCache.load(product.sku) // a la par de la apertura
    setParams({ articulo: product.sku })
  }
  const close = () => {
    setEditing(false)
    setLabelItems(null)
    setParams({}, { replace: true })
  }
  const canCreate = can("stock", "edit")
  const create = (barcode = "") => setParams({ nuevo: "1", ...(barcode && { codigo: barcode }) })

  const isForm = !labelItems && ((params.has("nuevo") && canCreate) || (!!opened && editing))
  const panel = labelItems ? (
    <LabelsPanel products={products} initial={labelItems} />
  ) : params.has("nuevo") && canCreate ? (
    <ProductForm
      barcode={params.get("codigo") ?? ""}
      onDone={product => { setSaved(product); setParams({ articulo: product.sku }, { replace: true }) }}
      onCancel={close}
    />
  ) : opened && editing ? (
    <ProductForm key={opened.sku} product={opened} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />
  ) : opened ? (
    <ProductPanel
      product={opened}
      stores={stores}
      storeId={myStore}
      onEdit={() => setEditing(true)}
      onLabel={() => setLabelItems([{ sku: opened.sku, quantity: 1 }])}
    />
  ) : code ? (
    <>
      <PanelHeader title={refreshing ? copy.loading : copy.detail.notFound.replace("{code}", code)} description={refreshing ? "" : copy.detail.notFoundDescription} />
      {!refreshing && canCreate && <PanelFooter><Button variant="primary" onClick={() => create(code)}><Plus />{copy.detail.create}</Button></PanelFooter>}
    </>
  ) : null

  const summary = [
    plural(groups.all.length, copy.summary.products[0], copy.summary.products[1]),
    groups.short.length ? `${groups.short.length} ${copy.summary.short}` : copy.summary.ok,
    ...(groups.low.length ? [`${groups.low.length} ${copy.summary.low}`] : []),
  ].join(" · ")

  const empty = (
    <EmptyState
      size="sm"
      icon={SearchX}
      title={copy.empty.title}
      description={copy.empty.description}
      action={{ label: copy.empty.clear, onClick: () => { setFilter("all"); setQuery("") } }}
    />
  )

  if (!products.length) {
    return (
      <>
        <PageHeader title={copy.title} />
        <EmptyState icon={PackagePlus} title={copy.empty.firstTitle} description={copy.empty.firstDescription} action={canCreate ? { label: copy.new, icon: Plus, onClick: () => create() } : undefined} />
        <PanelDialog wide={isForm} onClose={close}>{panel}</PanelDialog>
      </>
    )
  }

  const toolbar = (
    <div className="flex w-full flex-col gap-2 max-md:mb-3 md:flex-row md:flex-wrap">
      <SearchField label={copy.search} value={query} onChange={setQuery} />
      {stores.length > 1 && (
        <Choice
          label={copy.store}
          value={storeId ?? ALL}
          onChange={id => { setEveryStore(id === ALL); if (id !== ALL) setMyStore(id) }}
          options={[{ value: ALL, label: copy.allStores }, ...stores.map(s => ({ value: s.id, label: s.name }))]}
          className="w-full data-[size=default]:h-11 md:w-fit md:data-[size=default]:h-8"
        />
      )}
      <ToggleGroup variant="outline" spacing={0} value={[filter]} onValueChange={v => { if (v[0]) setFilter(v[0] as Filter) }} aria-label={copy.filterLabel} className="w-full md:w-fit">
        {(Object.keys(copy.filters) as Filter[]).filter(f => f !== "inactive" || groups.inactive.length).map(f => (
          <ToggleGroupItem key={f} value={f} className="h-11 flex-auto px-2 md:h-8">
            {copy.filters[f]}
            {f !== "all" && groups[f].length > 0 && <span className="text-muted-foreground tabular-nums">{groups[f].length}</span>}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )

  return (
    <>
      <PageHeader
        title={copy.title}
        description={summary}
        actions={
          <>
            <Button variant="outline" className="h-11 md:h-8" onClick={() => setLabelItems([])}><Tags />{copy.labelsAction}</Button>
            {canCreate && <Button variant="primary" className="h-11 md:h-8" onClick={() => create()}><Plus />{isMobile ? copy.newShort : copy.new}</Button>}
          </>
        }
      />

      {elsewhere > 0 && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-warning-soft py-1.5 pr-1.5 pl-3.5 text-sm text-warning-ink">
          {copy.elsewhere[elsewhere === 1 ? 0 : 1].replace("{n}", String(elsewhere))}
          <Button variant="warning-soft" className="h-11 md:h-8" onClick={() => { setEveryStore(true); setFilter("short"); setQuery("") }}>{copy.see}</Button>
        </div>
      )}

      {isMobile && toolbar}
      {isMobile ? <ProductCards rows={visible} onOpen={open} empty={empty} /> : <ProductTable toolbar={toolbar} rows={visible} onOpen={open} empty={empty} />}

      <PanelDialog wide={isForm} onClose={close}>{panel}</PanelDialog>
    </>
  )
}

function StatusBadge({ row }: { row: Row }) {
  if (row.missing) return <Badge variant="error">{copy.missing.replace("{n}", String(row.missing))}</Badge>
  if (row.low) return <Badge variant="warning">{copy.low}</Badge>
  return row.active ? null : <Badge variant="neutral">{copy.inactive}</Badge>
}

interface ListProps {
  rows: Row[]
  onOpen: (product: Product) => void
  empty: React.ReactNode
}

function ProductCards({ rows, onOpen, empty }: ListProps) {
  if (!rows.length) return <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">{empty}</div>
  return (
    <ul className="flex flex-col gap-2" aria-label={copy.title}>
      {rows.map(row => (
        // content-visibility: con cientos de artículos, los que no se ven no se dibujan.
        <li key={row.sku} className="[contain-intrinsic-height:auto_5.5rem] [content-visibility:auto]">
          <button
            type="button"
            onClick={() => onOpen(row)}
            onFocus={() => prefetchMovements(row.sku, true)}
            onPointerDown={() => prefetchMovements(row.sku, true)}
            className="flex w-full items-center gap-4 rounded-xl bg-panel p-3.5 text-left ring-1 ring-foreground/10 outline-none ring-inset focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
          >
            <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
              <span className="leading-snug font-medium">{row.name}</span>
              <span className="text-xs text-muted-foreground">
                <span className="font-mono">{row.sku}</span> · {copy.columns.onHand} {row.onHand} · {copy.columns.reserved} {row.reserved}
              </span>
              <StatusBadge row={row} />
            </span>
            <span className="shrink-0 text-right">
              <span className={cn("block text-2xl leading-none font-semibold tabular-nums", availableColor(row.available, row))}>{row.available}</span>
              <span className="text-xs text-muted-foreground">{copy.columns.available}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function ProductTable({ toolbar, rows, onOpen, empty }: ListProps & { toolbar: React.ReactNode }) {
  const columns = useMemo<DataTableColumn<Row>[]>(() => {
    const numeric = (key: "onHand" | "reserved" | "available" | "price"): DataTableColumn<Row> => ({
      accessorKey: key,
      meta: { className: "text-right tabular-nums" },
      header: ({ column }) => <DataTableColumnHeader column={column} title={copy.columns[key]} numeric />,
    })
    return [
      {
        accessorKey: "name",
        meta: { className: "min-w-56 whitespace-normal" },
        header: ({ column }) => <DataTableColumnHeader column={column} title={copy.columns.name} />,
        cell: ({ row }) => (
          <button type="button" className="rounded text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={copy.open.replace("{name}", row.original.name)} onClick={e => { e.stopPropagation(); onOpen(row.original) }}>
            <span className="font-medium">{row.original.name}</span>
            <span className="block font-mono text-xs text-muted-foreground">{row.original.sku}</span>
          </button>
        ),
      },
      { id: "status", header: copy.columns.status, cell: ({ row }) => <StatusBadge row={row.original} /> },
      numeric("onHand"),
      numeric("reserved"),
      { ...numeric("available"), cell: ({ row }) => <span className={cn("font-semibold", availableColor(row.original.available, row.original))}>{row.original.available}</span> },
      ...(canSeePrices() ? [{ ...numeric("price"), cell: ({ row }: { row: { original: Row } }) => formatCurrency(row.original.price ?? 0) }] : []),
    ]
    // `onOpen` solo depende de setParams, que es estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return <DataTable label={copy.title} columns={columns} data={rows} filters={() => toolbar} onRowClick={onOpen} onRowIntent={(row, now) => prefetchMovements(row.sku, now)} empty={empty} />
}
