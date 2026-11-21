import { useMemo } from "react"
import { Link } from "react-router"
import { ArrowRight, CircleCheck, ExternalLink, MessageCircle } from "lucide-react"
import type { Alert, Catalog, FieldId, Product, Seller, Settings } from "@/api/types"
import { DataTable, type DataTableColumn } from "@/components/data-table/data-table"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useIsMobile } from "@/hooks/use-mobile"
import { formatCurrency, formatLastRead, whatsappUrl } from "@/lib/format"
import { activeFields, isSilenced, unresolvedFields } from "@/lib/metrics"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { fill } from "./sellers-data"

interface CatalogRow {
  product: Product
  /** Campos que difieren y siguen abiertos. */
  open: string[]
  /** Campos que difieren pero están ignorados o pospuestos. */
  silenced: string[]
  href: string
}

const t = copy.catalog

function StatusBadge({ row }: { row: CatalogRow }) {
  if (row.open.length) return <Badge variant="warning">{t.outOfSync}</Badge>
  if (row.silenced.length) return <Badge variant="neutral">{t.ignored}</Badge>
  return (
    <Badge variant="outline">
      <span className="size-1.5 rounded-full bg-accept" aria-hidden="true" />
      {t.inSync}
    </Badge>
  )
}

/** Catálogo del vendedor contra la master, producto por producto. */
export function CatalogTab({ seller, alerts, catalog, settings, ownAlerts }: { seller: Seller; alerts: Alert[]; catalog: Catalog; settings: Settings; ownAlerts: Alert[] }) {
  const isMobile = useIsMobile()
  const fieldLabel = useMemo(() => new Map<FieldId, string>(catalog.fields.map(f => [f.id, f.label])), [catalog.fields])

  const rows = useMemo<CatalogRow[]>(
    () =>
      catalog.products.map(product => {
        const alert = alerts.find(a => a.sellerId === seller.id && a.sku === product.sku)
        const label = (f: { field: FieldId }) => fieldLabel.get(f.field) ?? f.field
        return {
          product,
          open: alert ? unresolvedFields(alert, settings).map(label) : [],
          silenced: alert ? activeFields(alert, settings).filter(isSilenced).map(label) : [],
          href: `${seller.adminUrl}/productos?buscar=${encodeURIComponent(product.sku)}`,
        }
      }),
    [catalog.products, alerts, seller, settings, fieldLabel],
  )
  const inSync = rows.filter(r => !r.open.length).length
  const hasDifferences = rows.some(r => r.open.length || r.silenced.length)

  const columns = useMemo<DataTableColumn<CatalogRow>[]>(
    () => [
      { id: "name", accessorFn: r => r.product.name, enableHiding: false, header: t.product, cell: ({ row }) => <span className="font-medium">{row.original.product.name}</span> },
      { id: "sku", accessorFn: r => r.product.sku, meta: { title: t.sku }, header: t.sku, cell: ({ row }) => <span className="font-mono text-[0.8125rem] text-muted-foreground">{row.original.product.sku}</span> },
      { id: "price", accessorFn: r => r.product.price, meta: { title: t.price, className: "text-right tabular-nums whitespace-nowrap" }, header: t.price, cell: ({ row }) => formatCurrency(row.original.product.price) },
      { id: "status", accessorFn: r => r.open.length, meta: { title: t.status }, header: t.status, cell: ({ row }) => <StatusBadge row={row.original} /> },
      {
        id: "differs",
        accessorFn: r => r.open.join(),
        meta: { title: t.differs },
        header: t.differs,
        cell: ({ row }) =>
          row.original.open.length ? row.original.open.join(", ") : row.original.silenced.length ? <span className="text-muted-foreground">{row.original.silenced.join(", ")}</span> : null,
      },
      {
        id: "link",
        enableHiding: false,
        meta: { className: "w-10 text-right" },
        header: () => <span className="sr-only">{t.pedix}</span>,
        cell: ({ row }) => <PedixLink row={row.original} />,
      },
    ],
    [],
  )

  // Mensaje de WhatsApp: la plantilla de la configuración con las diferencias abiertas.
  const differences = ownAlerts.map(a => `• ${a.productName}: ${unresolvedFields(a, settings).map(f => fieldLabel.get(f.field) ?? f.field).join(", ")}`).join("\n")
  const message = settings.alertTemplate
    .replace("{contact}", seller.contactName.split(" ")[0])
    .replace("{seller}", seller.name)
    .replace("{differences}", differences)

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[0.8125rem] text-muted-foreground">
        {fill(t.summary, { ok: inSync, total: rows.length })}
        {seller.connection !== "ok" && fill(t.lastRead, { when: formatLastRead(seller.minutesSinceRead) })}
      </p>

      {!hasDifferences && rows.length > 0 && (
        <ContentCard title={t.allSyncTitle} to={`/alertas?vendedor=${seller.id}`} linkLabel={t.seeAlerts}>
          <EmptyState size="sm" tone="success" icon={CircleCheck} title={t.allSyncTitle} description={t.allSyncDescription} />
        </ContentCard>
      )}

      {isMobile ? (
        <ul className="flex flex-col gap-2" aria-label={fill(t.label, { name: seller.name })}>
          {rows.map(row => (
            <li key={row.product.sku} className="flex flex-col gap-2 rounded-xl bg-panel p-3.5 shadow-card ring-1 ring-foreground/10">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 font-medium">{row.product.name}</span>
                <PedixLink row={row} />
              </span>
              <span className="flex items-center justify-between gap-3 text-[0.8125rem] text-muted-foreground">
                <span className="font-mono">{row.product.sku}</span>
                <span className="tabular-nums">{formatCurrency(row.product.price)}</span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
                <StatusBadge row={row} />
                {(row.open.length > 0 || row.silenced.length > 0) && <span className="text-muted-foreground">{(row.open.length ? row.open : row.silenced).join(", ")}</span>}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <DataTable label={fill(t.label, { name: seller.name })} columns={columns} data={rows} compact empty={t.empty} />
      )}

      {ownAlerts.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            variant="accept"
            nativeButton={false}
            render={<a href={whatsappUrl(seller.phone, message)} target="_blank" rel="noopener noreferrer" />}
            onClick={() => toast.success(fill(t.notifyToast, { name: seller.contactName.split(" ")[0] }), { description: t.notifyDescription })}
          >
            <MessageCircle />
            {t.notify}
          </Button>
          <Button variant="link" size="sm" className="h-auto px-0 text-[0.8125rem]" nativeButton={false} render={<Link to={`/alertas?vendedor=${seller.id}`} />}>
            {t.solve}
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      )}
    </div>
  )
}

function PedixLink({ row }: { row: CatalogRow }) {
  const label = fill(t.openInPedix, { name: row.product.name })
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      nativeButton={false}
      render={<a href={row.href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} />}
      onClick={e => e.stopPropagation()}
    >
      <ExternalLink />
    </Button>
  )
}
