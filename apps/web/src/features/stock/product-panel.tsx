// Detalle de un artículo: stock por tienda, accesos para moverlo y últimos movimientos.
import { useEffect, useState } from "react"
import { Link } from "react-router"
import { Pencil, Tags, type LucideIcon } from "lucide-react"
import { getAccount, getDocuments, getOrders, request, useData, useDataVersion, type DocumentType, type Movement, type Product, type Store } from "@/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import labels from "@/data/labels.json"
import { DOCUMENT_ICONS } from "@/lib/document-icons"
import { formatCurrency, formatShortDate } from "@/lib/format"
import { can } from "@/lib/permissions"
import { stockOf } from "@/lib/stock"
import { useScrollPages } from "@/hooks/use-scroll-pages"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { PanelBlock, PanelBody, PanelFooter, PanelHeader } from "./panel-dialog"

const t = copy.detail

export function ProductPanel({ product, stores, storeId, onEdit, onLabel }: {
  product: Product
  stores: Store[]
  /** Tienda en la que se mueve el stock desde acá. */
  storeId: string
  onEdit: () => void
  onLabel: () => void
}) {
  const store = stores.find(s => s.id === storeId)
  const documentUrl = (type: DocumentType) => {
    // El traslado va a la tienda donde falta (el formulario propone de cuál sacarlo); si no falta en ninguna, sale de esta.
    const short = type === "transfer" ? stores.find(s => stockOf(product, s.id).available < 0) : undefined
    const store: Record<string, string> = short || type === "entry" || type === "count" ? { hasta: short?.id ?? storeId } : { desde: storeId }
    return `/documentos?${new URLSearchParams({ nuevo: type, articulo: product.sku, ...store })}`
  }

  return (
    <>
      <PanelHeader title={product.name} description={<><span className="font-mono">{product.sku}</span>{product.price !== null && <> · {formatCurrency(product.price)}</>}</>} />
      <PanelBody>
        {!product.active && <Badge variant="neutral">{copy.inactive}</Badge>}
        <PanelBlock title={t.byStore}>
          {stores.length === 0 ? <p className="text-muted-foreground">{t.noStores}</p> : (
            <table className="w-full tabular-nums">
              <thead>
                <tr className="text-right text-xs text-muted-foreground">
                  <th className="py-1 text-left font-normal">{copy.store}</th>
                  <th className="py-1 pl-2 font-normal">{copy.columns.onHand}</th>
                  <th className="py-1 pl-2 font-normal">{copy.columns.reserved}</th>
                  <th className="py-1 pl-2 font-normal">{copy.columns.available}</th>
                </tr>
              </thead>
              <tbody>
                {stores.map(s => {
                  const { onHand, reserved, available } = stockOf(product, s.id)
                  return (
                    <tr key={s.id} className="border-t text-right">
                      <th scope="row" className={cn("py-2.5 text-left font-normal", s.id === storeId && "font-medium")}>{s.name}</th>
                      <td className="pl-2">{onHand}</td>
                      <td className="pl-2 text-muted-foreground">{reserved}</td>
                      <td className={cn("pl-2 font-semibold", availableColor(available, product))}>{available}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <p className="text-xs text-muted-foreground">
            {t.min}: {product.minStock}
            {product.barcode && <> · {t.barcode}: <span className="font-mono">{product.barcode}</span></>}
          </p>
        </PanelBlock>

        {store && can("documents", "edit") && (
          <PanelBlock title={t.actionsIn.replace("{store}", store.name)}>
            <div className="grid grid-cols-4 gap-2">
              {(Object.entries(DOCUMENT_ICONS) as [DocumentType, LucideIcon][]).map(([type, Icon]) => (
                <Button
                  key={type}
                  variant="outline"
                  className="h-16 flex-col gap-1.5 px-1 text-xs [&_svg]:size-5!"
                  nativeButton={false}
                  render={<Link to={documentUrl(type)} />}
                >
                  <Icon />{labels.documentType[type]}
                </Button>
              ))}
            </div>
          </PanelBlock>
        )}

        <PanelBlock title={t.movements}><Movements key={product.sku} sku={product.sku} stores={stores} /></PanelBlock>
      </PanelBody>
      <PanelFooter>
        {(can("stock", "edit") || can("prices", "edit")) && <Button variant="edit-soft" onClick={onEdit}><Pencil />{t.edit}</Button>}
        <Button variant="outline" onClick={onLabel}><Tags />{t.label}</Button>
      </PanelFooter>
    </>
  )
}

export const availableColor = (available: number, product: Product) =>
  available < 0 ? "text-delete-ink" : product.active && available < product.minStock ? "text-warning-ink" : ""

function Movements({ sku, stores }: { sku: string; stores: Store[] }) {
  const documents = useData(getDocuments)
  const orders = useData(getOrders)
  const { users } = useData(getAccount)
  const version = useDataVersion()
  const [movements, setMovements] = useState<Movement[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [visible, more] = useScrollPages(movements ?? [])

  useEffect(() => {
    let live = true
    request<Movement[]>("GET", `/movements?sku=${encodeURIComponent(sku)}`).then(
      list => { if (live) { setMovements(list); setFailed(false) } },
      () => { if (live) setFailed(true) },
    )
    return () => { live = false }
  }, [sku, version, attempt])

  if (!movements) {
    return failed ? (
      <div role="alert" className="flex items-center justify-between gap-3 text-muted-foreground">
        {t.movementsError}
        <Button variant="outline" className="h-11 text-foreground" onClick={() => setAttempt(n => n + 1)}>{t.retry}</Button>
      </div>
    ) : <p role="status" className="text-muted-foreground">{copy.loading}</p>
  }
  if (!movements.length) return <p className="text-muted-foreground">{t.noMovements}</p>

  const reason = (m: Movement) => {
    const document = documents.find(d => d.id === m.documentId)
    const order = orders.find(o => o.id === m.orderId)
    if (document) return { label: `${labels.documentType[document.type]} ${document.number}`, to: `/documentos?documento=${document.id}` }
    if (order) return { label: `${t.order} ${order.number}`, to: `/pedidos?pedido=${encodeURIComponent(order.number)}` }
    return { label: m.orderId ? t.order : t.document } // de hace más de 90 días: ya no está en la lista
  }

  return (
    <div className="relative">
      <ul className="flex flex-col divide-y">
        {visible.map(m => {
          const { label, to } = reason(m)
          return (
            <li key={m.id} className="flex items-start gap-3 py-2">
              <span className={cn("w-9 shrink-0 font-semibold tabular-nums", m.quantity > 0 && "text-accept-ink")}>
                {m.quantity > 0 ? `+${m.quantity}` : `−${-m.quantity}`}
              </span>
              <span className="min-w-0 flex-1">
                {to ? <Link to={to} className="-my-2 inline-block py-2 font-medium underline-offset-4 hover:underline">{label}</Link> : <span className="font-medium">{label}</span>}
                <span className="block text-xs text-muted-foreground">
                  {stores.find(s => s.id === m.storeId)?.name ?? m.storeId} · {users.find(u => u.id === m.userId)?.name ?? t.system}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs text-muted-foreground">
                {formatShortDate(m.createdAt)}
                <span className="block tabular-nums">{t.left.replace("{n}", String(m.balance))}</span>
              </span>
            </li>
          )
        })}
      </ul>
      {more}
    </div>
  )
}
