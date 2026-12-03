import { useMemo, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import { ClipboardCheck, PackageMinus, PackagePlus, Plus, Search, SearchX, Store, Truck } from "lucide-react"
import { getAccount, getDocuments, getProducts, getStores, useData, useDataRefresh, type DocumentType, type StockDocument } from "@/api"
import { DataTable, type DataTableColumn } from "@/components/data-table/data-table"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { DocumentStatusBadge } from "@/components/domain/status-badges"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import labels from "@/data/labels.json"
import { Choice } from "@/features/stock/form-fields"
import { PanelDialog, PanelHeader } from "@/features/stock/panel-dialog"
import { useIsMobile } from "@/hooks/use-mobile"
import { formatShortDate } from "@/lib/format"
import copy from "./copy.json"
import { DocumentForm } from "./document-form"
import { DocumentPanel, Route, unitsOf } from "./document-panel"

const ALL = "all"
const PAGE = 15
const ICONS = { entry: PackagePlus, exit: PackageMinus, count: ClipboardCheck, transfer: Truck }
const TYPES = Object.keys(ICONS) as DocumentType[]
const isWaiting = (d: StockDocument) => d.status === "pending" || d.status === "in_transit"

export default function Page() {
  const documents = useData(getDocuments)
  const stores = useData(getStores)
  const products = useData(getProducts)
  const { refreshing } = useDataRefresh()
  const isMobile = useIsMobile()
  const [params, setParams] = useSearchParams()
  const [type, setType] = useState<string>(ALL)
  const [query, setQuery] = useState("")
  /** Recién creado: se muestra aunque la lista todavía se esté releyendo. */
  const [created, setCreated] = useState<StockDocument | null>(null)

  const storeName = (id: string | null) => stores.find(s => s.id === id)?.name ?? ""
  const search = query.trim().toLowerCase()
  const visible = documents
    .filter(d => type === ALL || d.type === type)
    .filter(d => !search || [d.number, storeName(d.fromStoreId), storeName(d.toStoreId), ...d.items.flatMap(i => [i.name, i.sku])].join(" ").toLowerCase().includes(search))
    .sort((a, b) => Number(isWaiting(b)) - Number(isWaiting(a))) // el resto ya viene del más nuevo al más viejo

  const open = (document: StockDocument) => setParams({ documento: String(document.id) })
  const close = () => setParams({}, { replace: true })
  const start = (next: DocumentType) => setParams({ nuevo: next })

  // Alta: ?nuevo=entry|exit|count|transfer
  const newType = TYPES.find(x => x === params.get("nuevo"))
  if (newType && stores.some(s => s.active) && products.length) {
    return (
      <DocumentForm
        key={params.toString()}
        type={newType}
        params={params}
        onDone={document => { setCreated(document); setParams({ documento: String(document.id) }, { replace: true }) }}
      />
    )
  }

  // Detalle: ?documento=ID
  const id = params.get("documento")
  const opened = id ? (documents.find(d => d.id === Number(id)) ?? (created?.id === Number(id) ? created : undefined)) : undefined
  const dialog = (
    <PanelDialog onClose={close}>
      {opened
        ? <DocumentPanel key={opened.id} document={opened} onClose={close} />
        : id && <PanelHeader title={refreshing ? copy.detail.loading : copy.detail.notFound} description={refreshing ? "" : copy.detail.notFoundDescription} />}
    </PanelDialog>
  )

  const first = !stores.some(s => s.active) ? (
    <EmptyState icon={Store} title={copy.empty.storesTitle} description={copy.empty.storesDescription} action={{ label: copy.empty.storesAction, to: "/configuracion" }} />
  ) : !products.length ? (
    <EmptyState icon={PackagePlus} title={copy.empty.productsTitle} description={copy.empty.productsDescription} action={{ label: copy.empty.productsAction, to: "/stock?nuevo=1" }} />
  ) : !documents.length ? (
    <EmptyState icon={PackagePlus} title={copy.empty.firstTitle} description={copy.empty.firstDescription} action={{ label: copy.empty.firstAction, icon: Plus, onClick: () => start("entry") }} />
  ) : null
  if (first) return <><PageHeader title={copy.title} />{first}{dialog}</>

  const waiting = (["pending", "in_transit"] as const)
    .map(status => ({ status, n: documents.filter(d => d.status === status).length }))
    .filter(x => x.n)
    .map(x => `${x.n} ${copy.summary[x.status]}`)

  const empty = (
    <EmptyState
      size="sm"
      icon={SearchX}
      title={copy.empty.title}
      description={copy.empty.description}
      action={{ label: copy.empty.clear, onClick: () => { setType(ALL); setQuery("") } }}
    />
  )

  const toolbar = (
    <div className="flex flex-col gap-2 max-md:mb-3 md:flex-row">
      <div className="relative md:w-72">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={copy.search} aria-label={copy.search} className="h-11 pl-8 md:h-8" />
      </div>
      <Choice
        label={copy.type}
        value={type}
        onChange={setType}
        options={[{ value: ALL, label: copy.allTypes }, ...TYPES.map(x => ({ value: x, label: labels.documentType[x] }))]}
        className="w-full data-[size=default]:h-11 md:w-fit md:data-[size=default]:h-8"
      />
    </div>
  )

  return (
    <>
      <PageHeader
        title={copy.title}
        description={waiting.join(" · ") || copy.summary.none}
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="primary" className="h-11 md:h-8" />}><Plus />{copy.new}</DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              {TYPES.map(x => {
                const Icon = ICONS[x]
                return (
                  <DropdownMenuItem key={x} onClick={() => start(x)} className="min-h-12 gap-3">
                    <Icon />
                    <span>
                      <span className="block font-medium">{labels.documentType[x]}</span>
                      <span className="block text-xs text-muted-foreground">{copy.newHint[x]}</span>
                    </span>
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      {isMobile && toolbar}
      {isMobile ? (
        visible.length
          ? <DocumentCards key={`${type} ${search}`} documents={visible} onOpen={open} />
          : <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">{empty}</div>
      ) : (
        <DocumentTable toolbar={toolbar} documents={visible} onOpen={open} empty={empty} />
      )}
      {dialog}
    </>
  )
}

interface ListProps {
  documents: StockDocument[]
  onOpen: (document: StockDocument) => void
}

/** Teléfono: primero lo que espera una acción, después el historial. */
function DocumentCards({ documents, onOpen }: ListProps) {
  const [shown, setShown] = useState(PAGE)
  const groups = [
    { title: copy.waiting, rows: documents.filter(isWaiting) },
    { title: copy.history, rows: documents.filter(d => !isWaiting(d)).slice(0, shown) },
  ].filter(g => g.rows.length)
  const total = documents.filter(d => !isWaiting(d)).length

  return (
    <div className="flex flex-col gap-5">
      {groups.map(group => (
        <section key={group.title}>
          <h2 className="mb-2 text-sm font-semibold">{group.title}</h2>
          <ul className="flex flex-col gap-2">
            {group.rows.map(d => {
              const Icon = ICONS[d.type]
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(d)}
                    className="flex w-full items-start gap-3 rounded-xl bg-panel p-3.5 text-left text-sm shadow-card ring-1 ring-foreground/10 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
                  >
                    <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-medium">{labels.documentType[d.type]} <span className="font-mono font-normal text-muted-foreground">{d.number}</span></span>
                        {d.status !== "done" && <DocumentStatusBadge status={d.status} />}
                      </span>
                      <span><Route document={d} /></span>
                      <span className="text-xs text-muted-foreground">{unitsOf(d)} · {formatShortDate(d.createdAt)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {total > shown && <Button variant="outline" className="h-11" onClick={() => setShown(n => n + PAGE)}>{copy.loadMore}</Button>}
    </div>
  )
}

function Author({ id }: { id: string }) {
  return useData(getAccount).users.find(u => u.id === id)?.name
}

function DocumentTable({ toolbar, documents, onOpen, empty }: ListProps & { toolbar: ReactNode; empty: ReactNode }) {
  const columns = useMemo<DataTableColumn<StockDocument>[]>(() => [
    {
      accessorKey: "number",
      header: copy.columns.number,
      enableHiding: false,
      cell: ({ row: { original: d } }) => (
        <button type="button" className="rounded text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={copy.open.replace("{number}", d.number)} onClick={e => { e.stopPropagation(); onOpen(d) }}>
          <span className="font-medium">{labels.documentType[d.type]}</span> <span className="font-mono text-muted-foreground">{d.number}</span>
        </button>
      ),
    },
    { id: "status", meta: { title: copy.columns.status }, header: copy.columns.status, cell: ({ row }) => <DocumentStatusBadge status={row.original.status} /> },
    { id: "route", meta: { title: copy.columns.route }, header: copy.columns.route, cell: ({ row }) => <Route document={row.original} /> },
    {
      id: "items",
      meta: { title: copy.columns.items, className: "max-w-56 truncate" },
      header: copy.columns.items,
      cell: ({ row: { original: d } }) => <>{unitsOf(d)} <span className="text-muted-foreground">· {d.items.map(i => i.name).join(", ")}</span></>,
    },
    { id: "by", meta: { title: copy.columns.by }, header: copy.columns.by, cell: ({ row }) => <Author id={row.original.createdBy} /> },
    { accessorKey: "createdAt", meta: { title: copy.columns.date }, header: copy.columns.date, cell: ({ row }) => formatShortDate(row.original.createdAt) },
    // `onOpen` solo depende de setParams, que es estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [])
  return <DataTable label={copy.title} columns={columns} data={documents} initialHidden={{ by: false }} filters={() => toolbar} onRowClick={onOpen} empty={empty} />
}
