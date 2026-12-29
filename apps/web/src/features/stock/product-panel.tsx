// Detalle de un artículo: stock por tienda, accesos para moverlo y últimos movimientos.
import { useEffect, useSyncExternalStore } from "react"
import { Link } from "react-router"
import { Pencil, Tags, type LucideIcon } from "lucide-react"
import { getAccount, getDocuments, getOrders, useData, useDataVersion, type DocumentType, type Movement, type Product, type Store } from "@/api"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import labels from "@/data/labels.json"
import { ProductPhoto } from "@/features/catalog/product-photo"
import { variantParts, VariantsSummary } from "@/features/catalog/variants"
import { ProductBadges } from "./product-badges"
import { DOCUMENT_ICONS } from "@/lib/document-icons"
import { formatCurrency, formatShortDate } from "@/lib/format"
import { can } from "@/lib/permissions"
import { stockOf } from "@/lib/stock"
import { cn } from "@/lib/utils"
import { stockProblem } from "./stock-utils"
import copy from "./copy.json"
import { movementsCache } from "./movements"
import { PanelBlock, PanelBody, PanelFooter, PanelHeader } from "./panel-dialog"

const t = copy.detail
const MOVEMENTS_SHOWN = 3
/** Alto de cada movimiento (en el teléfono, con lugar para dos renglones de detalle) y el del bloque entero: cargando,
 *  con error, vacío o con datos mide lo mismo, y la ficha no salta. */
const MOVEMENT_ROW = "flex h-17 items-start gap-3 py-2 sm:h-13"
const MOVEMENTS_HEIGHT = "min-h-[calc(12.75rem+2px)] sm:min-h-[calc(9.75rem+2px)]"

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
    const short = type === "transfer" ? stores.find(s => stockProblem(product, [s.id]).missing > 0) : undefined
    const store: Record<string, string> = short || type === "entry" || type === "count" ? { hasta: short?.id ?? storeId } : { desde: storeId }
    return `/documentos?${new URLSearchParams({ nuevo: type, articulo: product.sku, ...store })}`
  }

  return (
    <>
      <PanelHeader title={product.name} description={<><span className="font-mono">{product.sku}</span>{product.price !== null && <> · {formatCurrency(product.price)}</>}</>} />
      <PanelBody>
        <div className="flex items-start gap-4">
          <ProductPhoto eager id={product.photos[0]} alt={product.name} className="h-24 w-32 shrink-0 rounded-lg ring-1 ring-foreground/10" />
          <ProductBadges product={product} storeIds={stores.map(s => s.id)} />
        </div>
        <VariantsSummary product={product} />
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
                {stores.flatMap(s => {
                  const { onHand, reserved, available } = stockOf(product, s.id)
                  return [
                    <tr key={s.id} className="border-t text-right">
                      <th scope="row" className={cn("py-2.5 text-left font-normal", s.id === storeId && "font-medium")}>{s.name}</th>
                      <td className="pl-2">{onHand}</td>
                      <td className="pl-2 text-muted-foreground">{reserved}</td>
                      <td className={cn("pl-2 font-semibold", availableColor(available, product))}>{available}</td>
                    </tr>,
                    ...variantParts(product).map(part => ({ part, stock: stockOf(product, s.id, part.id) }))
                      .filter(({ part, stock }) => part.id !== null || stock.onHand || stock.reserved)
                      .map(({ part, stock }) => (
                        <tr key={`${s.id} ${part.id}`} className="text-right text-xs text-muted-foreground">
                          <th scope="row" className="pb-2 pl-3 text-left font-normal">{part.name}</th>
                          <td className="pb-2 pl-2">{stock.onHand}</td>
                          <td className="pb-2 pl-2">{stock.reserved}</td>
                          <td className={cn("pb-2 pl-2", stock.available < 0 && "font-medium text-delete-ink")}>{stock.available}</td>
                        </tr>
                      )),
                  ]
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

        <PanelBlock title={t.movements}><div className={MOVEMENTS_HEIGHT}><Movements product={product} stores={stores} /></div></PanelBlock>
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

function Movements({ product: { sku, variants }, stores }: { product: Product; stores: Store[] }) {
  const documents = useData(getDocuments)
  const orders = useData(getOrders)
  const { users } = useData(getAccount)
  const version = useDataVersion()
  const { value: movements, failed } = useSyncExternalStore(movementsCache.subscribe, () => movementsCache.get(sku)) ?? {}
  // Casi siempre ya se pidió en la lista: esto cubre entrar con el enlace y releer después de guardar.
  useEffect(() => movementsCache.load(sku), [sku, version])

  if (!movements) {
    return failed ? (
      <div role="alert" className="flex items-center justify-between gap-3 text-muted-foreground">
        {t.movementsError}
        <Button variant="outline" className="h-11 text-foreground" onClick={() => movementsCache.load(sku)}>{t.retry}</Button>
      </div>
    ) : <MovementsSkeleton />
  }
  if (!movements.length) return <p className="text-muted-foreground">{t.noMovements}</p>

  const reason = (m: Movement) => {
    const document = documents.find(d => d.id === m.documentId)
    const order = orders.find(o => o.id === m.orderId)
    if (document) return { label: `${labels.documentType[document.type]} ${document.number}`, to: `/documentos?documento=${document.id}` }
    if (order) return { label: `${t.order} ${order.number}`, to: `/pedidos?pedido=${encodeURIComponent(order.number)}` }
    // De hace más de 90 días (ya no está en la lista) o de un pedido de otro vendedor (la API no dice cuál).
    return { label: m.documentId ? t.document : t.order }
  }

  return (
    <ul className="flex flex-col divide-y">
      {movements.slice(0, MOVEMENTS_SHOWN).map(m => {
        const { label, to } = reason(m)
        return (
          <li key={m.id} className={MOVEMENT_ROW}>
            <span className={cn("w-9 shrink-0 font-semibold tabular-nums", m.quantity > 0 && "text-accept-ink")}>
              {m.quantity > 0 ? `+${m.quantity}` : `−${-m.quantity}`}
            </span>
            <span className="min-w-0 flex-1">
              {to ? <Link to={to} className="-my-2 block w-fit max-w-full truncate py-2 font-medium underline-offset-4 hover:underline">{label}</Link> : <span className="block truncate font-medium">{label}</span>}
              <span className="line-clamp-2 text-xs text-muted-foreground sm:line-clamp-1">
                {m.variantId !== null && `${variants.find(v => v.id === m.variantId)?.name} · `}{stores.find(s => s.id === m.storeId)?.name ?? m.storeId} · {users.find(u => u.id === m.userId)?.name ?? t.system}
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
  )
}

function MovementsSkeleton() {
  return (
    <div role="status" className="flex flex-col divide-y">
      <span className="sr-only">{copy.loading}</span>
      {Array.from({ length: MOVEMENTS_SHOWN }, (_, i) => (
        <div key={i} className={MOVEMENT_ROW}>
          <Skeleton className="my-0.5 h-4 w-9 shrink-0" />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="mt-0.5 h-4 w-28" />
            <Skeleton className="h-3 w-3/5" />
          </span>
          <Skeleton className="mt-0.5 h-3 w-16 shrink-0" />
        </div>
      ))}
    </div>
  )
}
