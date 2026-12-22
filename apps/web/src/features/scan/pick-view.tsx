// Preparar un pedido y mover un traslado: se tilda cada artículo al escanearlo y recién ahí sale o entra.
import { useState } from "react"
import { Link } from "react-router"
import { PackageCheck, Truck } from "lucide-react"
import { getDocuments, getProducts, getStores, useData, type Order, type StockDocument } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { DocumentStatusBadge, OrderStatusBadge } from "@/components/domain/status-badges"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import labels from "@/data/labels.json"
import { fill } from "@/lib/format"
import { setOrderStatus } from "@/lib/orders"
import { setDocumentStatus, shortages } from "@/lib/stock"
import copy from "./copy.json"
import { pending, type Line, type Picked } from "./lines"
import { ActionBar, CloseButton, PickList, type Say } from "./parts"
import { can } from "@/lib/permissions"
import { itemLabel, unitsBySku } from "@/features/orders/order-rules"

/** Clave con que se guarda lo tildado, o null si no hay nada que tildar. */
export const orderPickKey = (order: Order) => (order.stockOut || order.status === "cancelled" ? null : `order ${order.id}`)
/**
 * Se tilda escaneando el código, y las variantes de un artículo comparten el suyo: van en un renglón, con el detalle
 * de cuántas de cada una ("Colchón 140 (1 Con esquineros, 2 sin variante)").
 */
export const pickLines = (items: StockDocument["items"]): (Line & { name: string })[] =>
  unitsBySku(items).map(({ sku, quantity }) => {
    const lines = items.filter(i => i.sku === sku)
    const name = lines.length === 1
      ? itemLabel(lines[0])
      : `${lines[0].name} (${lines.map(l => `${l.quantity} ${l.variant || copy.pick.plain}`).join(", ")})`
    return { sku, quantity, name }
  })

export const documentPickKey = (doc: StockDocument) =>
  doc.type === "transfer" && (doc.status === "pending" || doc.status === "in_transit") ? `document ${doc.id} ${doc.status}` : null

interface ViewProps {
  storeId: string
  picked: Picked
  onPicked: (picked: Picked) => void
  /** Ya salió o entró: lo tildado no hace falta más. */
  onDone: () => void
  onClose: () => void
  say: Say
}

export function OrderView({ order, storeId, picked, onPicked, onDone, onClose, say }: ViewProps & { order: Order }) {
  const products = useData(getProducts)
  const transfers = useData(getDocuments).filter(d => d.orderId === order.id && (d.status === "pending" || d.status === "in_transit"))
  const store = useStoreName()
  const { saving, run } = useSave(say)
  // Sin permiso para mover el pedido se ve lo que lleva, sin tildar ni despachar.
  const picking = can("fulfillment", "edit") && !!orderPickKey(order)
  const missing = shortages(order, products)
  const items = pickLines(order.items)
  const left = picking ? pending(items, picked) : 0

  const advance = (status: "dispatched" | "delivered") =>
    run(async () => {
      await setOrderStatus(order.id, status)
      onDone()
      return fill(copy.order[status], order)
    })
  const deliver = <Button key="deliver" variant="primary" className="flex-1" disabled={saving} onClick={() => advance("delivered")}><PackageCheck />{copy.order.deliver}</Button>
  const dispatch = <Button key="dispatch" variant="primary" className="flex-1" disabled={saving} onClick={() => advance("dispatched")}><Truck />{copy.order.dispatch}</Button>

  return (
    <div className="flex flex-col gap-3">
      <ContentCard
        title={<span className="text-base">{order.number} · {order.customerName}</span>}
        description={[labels.deliveryMethod[order.deliveryMethod], order.deliveryMethod === "delivery" && order.customerAddress, order.deliverySlot].filter(Boolean).join(" · ")}
        headerAction={<CloseButton onClick={onClose} />}
        bodyClassName="max-h-none"
        to={`/pedidos?pedido=${encodeURIComponent(order.number)}`}
        linkLabel={copy.order.details}
        actions={left > 0 && <MarkAll items={items} onPicked={onPicked} />}
      >
        <div className="flex flex-wrap gap-1.5">
          <OrderStatusBadge status={order.status} />
          {picking && <Place text={fill(copy.pick.from, { store: store(order.storeId) })} here={order.storeId === storeId} myStore={store(storeId)} />}
        </div>
        {order.notes && <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-pretty">{order.notes}</p>}
        {missing.length > 0 && (
          <Alert variant="warning" className="mt-3">
            <AlertTitle>{fill(copy.order.shortage, { store: store(order.storeId) })}</AlertTitle>
            <ul>{missing.map(m => <li key={m.key}>{m.missing} × {m.name}</li>)}</ul>
            {transfers.length > 0 ? (
              <p className="mt-1">
                {copy.order.openTransfers}{" "}
                {transfers.map(d => <Link key={d.id} to={`/escanear?documento=${d.id}`} className="inline-block py-2 pr-2 font-medium underline">{d.number}</Link>)}
              </p>
            ) : can("documents", "edit") && (
              <Button variant="warning" className="mt-2 h-11" nativeButton={false} render={<Link to={`/documentos?nuevo=transfer&pedido=${order.id}&hasta=${encodeURIComponent(order.storeId)}`} />}>
                {copy.order.createTransfer}
              </Button>
            )}
          </Alert>
        )}
        <div className="mt-2"><PickList items={items} picked={picked} onPick={picking ? (sku, n) => onPicked({ ...picked, [sku]: n }) : undefined} /></div>
      </ContentCard>
      {picking && (
        <ActionBar>
          {left > 0 ? <Left n={left} /> : order.deliveryMethod === "pickup" ? deliver : [dispatch, <Button key="deliver" variant="neutral" disabled={saving} onClick={() => advance("delivered")}>{copy.order.deliver}</Button>]}
        </ActionBar>
      )}
      {order.status === "dispatched" && can("fulfillment", "edit") && <ActionBar>{deliver}</ActionBar>}
    </div>
  )
}

export function DocumentView({ doc, storeId, picked, onPicked, onDone, onClose, say }: ViewProps & { doc: StockDocument }) {
  const store = useStoreName()
  const { saving, run } = useSave(say)
  const picking = can("documents", "edit") && !!documentPickKey(doc)
  const arriving = doc.status === "in_transit"
  const items = pickLines(doc.items)
  const left = picking ? pending(items, picked) : 0
  // Dónde hay que estar: en el origen para despachar, en el destino para recibir.
  const here = picking ? (arriving ? doc.toStoreId : doc.fromStoreId) : storeId

  const advance = () =>
    run(async () => {
      await setDocumentStatus(doc.id, arriving ? "done" : "in_transit")
      onDone()
      return fill(arriving ? copy.document.received : copy.document.dispatched, doc)
    })

  return (
    <div className="flex flex-col gap-3">
      <ContentCard
        title={<span className="text-base">{labels.documentType[doc.type]} {doc.number}</span>}
        description={doc.notes}
        headerAction={<CloseButton onClick={onClose} />}
        bodyClassName="max-h-none"
        legend={picking && arriving && <p className="text-[0.8125rem] text-muted-foreground text-pretty">{copy.document.shortReceipt}</p>}
        to={`/documentos?documento=${doc.id}`}
        linkLabel={copy.document.details}
        actions={left > 0 && <MarkAll items={items} onPicked={onPicked} />}
      >
        <div className="flex flex-wrap gap-1.5">
          <DocumentStatusBadge status={doc.status} />
          {doc.fromStoreId && <Place text={fill(copy.pick.from, { store: store(doc.fromStoreId) })} here={arriving || here === storeId} myStore={store(storeId)} />}
          {doc.toStoreId && <Place text={fill(copy.pick.to, { store: store(doc.toStoreId) })} here={!arriving || here === storeId} myStore={store(storeId)} />}
        </div>
        <div className="mt-2"><PickList items={items} picked={picked} onPick={picking ? (sku, n) => onPicked({ ...picked, [sku]: n }) : undefined} /></div>
      </ContentCard>
      {picking && (
        <ActionBar>
          {left > 0 ? <Left n={left} /> : (
            <Button variant="primary" className="flex-1" disabled={saving} onClick={advance}>
              {arriving ? <PackageCheck /> : <Truck />}{arriving ? copy.document.receive : copy.document.dispatch}
            </Button>
          )}
        </ActionBar>
      )}
    </div>
  )
}

/** Tienda que participa, y aviso si no es la que tiene elegida este equipo. */
const Place = ({ text, here, myStore }: { text: string; here: boolean; myStore: string }) =>
  here ? <Badge variant="outline">{text}</Badge> : <Badge variant="warning">{text} · {fill(copy.pick.otherStore, { store: myStore })}</Badge>

const Left = ({ n }: { n: number }) => (
  <p role="status" className="grid flex-1 place-items-center font-medium text-muted-foreground">{fill(copy.pick.left[n === 1 ? 0 : 1], { n })}</p>
)

const MarkAll = ({ items, onPicked }: { items: Line[]; onPicked: (picked: Picked) => void }) => (
  <Button variant="accept-soft" className="-mr-2.5 h-11" onClick={() => onPicked(Object.fromEntries(items.map(i => [i.sku, i.quantity])))}>{copy.pick.markAll}</Button>
)

function useStoreName() {
  const stores = useData(getStores)
  return (id: string) => stores.find(s => s.id === id)?.name ?? id
}

function useSave(say: Say) {
  const [saving, setSaving] = useState(false)
  const run = async (action: () => Promise<string>) => {
    setSaving(true)
    try {
      say(true, await action())
    } catch (error) {
      say(false, (error as Error).message)
    }
    setSaving(false)
  }
  return { saving, run }
}
