// Detalle de un documento: qué se movió, el QR para recibirlo, la hoja que acompaña la mercadería y sus pasos.
import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { ArrowRight, Ban, PackageCheck, Printer, Truck } from "lucide-react"
import { getAccount, getOrders, getStores, useData, type ApiError, type DocumentStatus, type StockDocument } from "@/api"
import { CodeImage } from "@/components/domain/code-image"
import { PrintPortal } from "@/components/domain/print-portal"
import { DocumentStatusBadge } from "@/components/domain/status-badges"
import { Button } from "@/components/ui/button"
import labels from "@/data/labels.json"
import { PanelBlock, PanelBody, PanelFooter, PanelHeader } from "@/features/stock/panel-dialog"
import { documentUrl } from "@/lib/codes"
import { formatShortDate, plural } from "@/lib/format"
import { can } from "@/lib/permissions"
import { setDocumentStatus } from "@/lib/stock"
import { toast } from "@/lib/toast"
import { itemLabel, lineKey } from "@/features/orders/order-rules"
import copy from "./copy.json"

const t = copy.detail
const LONG = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeStyle: "short" })

/** Tiendas de un documento: "Depósito Central → Local Río Cuarto", o la única que tiene. */
export function Route({ document }: { document: StockDocument }) {
  const stores = useData(getStores)
  const storeName = (id: string | null) => stores.find(s => s.id === id)?.name ?? copy.noStore
  if (document.type !== "transfer") return <>{storeName(document.toStoreId ?? document.fromStoreId)}</>
  return (
    <>
      {storeName(document.fromStoreId)} <ArrowRight className="inline size-3.5 align-[-2px]" aria-label={copy.to} /> {storeName(document.toStoreId)}
    </>
  )
}

export function DocumentPanel({ document, onClose }: { document: StockDocument; onClose: () => void }) {
  const stores = useData(getStores)
  const orders = useData(getOrders)
  const { users } = useData(getAccount)
  const [printing, setPrinting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const editable = can("documents", "edit")
  const [failure, setFailure] = useState("")

  const storeName = (id: string | null) => stores.find(s => s.id === id)?.name ?? copy.noStore
  const order = orders.find(o => o.id === document.orderId)
  const author = users.find(u => u.id === document.createdBy)?.name ?? ""
  const from = storeName(document.fromStoreId), to = storeName(document.toStoreId)
  const open = document.status === "pending" || document.status === "in_transit"

  const change = async (status: Exclude<DocumentStatus, "pending">, message: string) => {
    setSaving(true)
    setFailure("")
    try {
      await setDocumentStatus(document.id, status)
      toast.success(message, { description: document.number })
      onClose() // y no queda "Recibir" donde recién se tocó "Despachar"
    } catch (error) {
      setFailure((error as ApiError).message)
      setCancelling(false)
      setSaving(false)
    }
  }

  return (
    <>
      <PanelHeader
        title={<>{labels.documentType[document.type]} <span className="font-mono text-base font-medium">{document.number}</span></>}
        description={<Route document={document} />}
      />
      <PanelBody>
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col items-start gap-3">
            <DocumentStatusBadge status={document.status} />
            <dl className="flex flex-col gap-1.5">
              <Row term={t.by}>{author}, {formatShortDate(document.createdAt).toLowerCase()}</Row>
              {document.orderId && (
                <Row term={t.order}>
                  {order
                    ? <Link to={`/pedidos?pedido=${encodeURIComponent(order.number)}`} className="-my-2 inline-block py-2 font-medium underline underline-offset-4">{order.number}</Link>
                    : document.orderId}
                </Row>
              )}
              {document.notes && <Row term={t.notes}>{document.notes}</Row>}
            </dl>
          </div>
          {open && <CodeImage type="qr" value={documentUrl(document.id)} label={t.qr.replace("{number}", document.number)} className="size-28 shrink-0 rounded-lg p-2" />}
        </div>

        <PanelBlock title={`${t.items} · ${unitsOf(document)}`}>
          <ul className="flex flex-col divide-y">
            {document.items.map(item => (
              <li key={lineKey(item)} className="flex items-center gap-3 py-2.5">
                <span className="min-w-8 text-lg font-semibold tabular-nums">{item.quantity}</span>
                <span className="min-w-0">
                  <span className="block leading-snug">{itemLabel(item)}</span>
                  <Link to={`/stock?articulo=${encodeURIComponent(item.sku)}`} className="-my-2 inline-block py-2 font-mono text-xs text-muted-foreground underline-offset-4 hover:underline">{item.sku}</Link>
                </span>
              </li>
            ))}
          </ul>
        </PanelBlock>
      </PanelBody>

      {cancelling ? (
        <PanelFooter note={<><b className="block text-sm font-semibold text-foreground">{t.cancelTitle}</b>{(document.status === "pending" ? t.cancelPending : t.cancelInTransit).replace("{store}", from)}</>}>
          <Button variant="neutral" autoFocus onClick={() => setCancelling(false)}>{t.keep}</Button>
          <Button variant="delete" disabled={saving} onClick={() => change("cancelled", t.cancelled)}><Ban />{saving ? t.saving : t.cancel}</Button>
        </PanelFooter>
      ) : (
        <PanelFooter
          error={failure}
          note={document.status === "pending" ? t.dispatchHint.replace("{store}", from) : document.status === "in_transit" && t.receiveHint.replace("{store}", to)}
        >
          {editable && open && <Button variant="delete-soft" disabled={saving} onClick={() => setCancelling(true)}>{t.cancelShort}</Button>}
          <Button variant="outline" onClick={() => setPrinting(true)}><Printer />{t.print}</Button>
          {editable && document.status === "pending" && (
            <Button variant="primary" disabled={saving} onClick={() => change("in_transit", t.dispatched.replace("{store}", to))}><Truck />{saving ? t.saving : t.dispatch}</Button>
          )}
          {editable && document.status === "in_transit" && (
            <Button variant="primary" disabled={saving} onClick={() => change("done", t.received.replace("{store}", to))}><PackageCheck />{saving ? t.saving : t.receive}</Button>
          )}
        </PanelFooter>
      )}

      {printing && (
        <PrintPortal onDone={() => setPrinting(false)}>
          <Paper document={document} from={document.fromStoreId && from} to={document.toStoreId && to} author={author} orderNumber={order?.number} />
        </PrintPortal>
      )}
    </>
  )
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

export const unitsOf = (document: StockDocument) =>
  plural(document.items.reduce((n, i) => n + i.quantity, 0), copy.units[0], copy.units[1])

/** Hoja A4 que viaja con la mercadería: qué va, a dónde, y el QR para recibirla. */
function Paper({ document, from, to, author, orderNumber }: { document: StockDocument; from: string | null; to: string | null; author: string; orderNumber?: string }) {
  const p = copy.paper
  const transfer = document.type === "transfer"
  const cell = "border-b border-neutral-300 py-2 pr-3 text-left align-top"
  return (
    <article className="paper-doc flex flex-col gap-6 bg-white text-[13px] leading-snug text-neutral-900">
      <header className="flex items-start justify-between gap-6 border-b border-neutral-300 pb-5">
        <div>
          <h1 className="text-xl font-semibold">{labels.documentType[document.type]} <span className="font-mono">{document.number}</span></h1>
          <p className="mt-1 text-neutral-600">{LONG.format(document.createdAt)} · {author}</p>
          <dl className="mt-4 flex flex-col gap-1 text-base">
            {transfer ? (
              <>
                <div className="flex gap-2"><dt className="w-20 text-neutral-600">{t.from}</dt><dd className="font-medium">{from}</dd></div>
                <div className="flex gap-2"><dt className="w-20 text-neutral-600">{t.toStore}</dt><dd className="font-medium">{to}</dd></div>
              </>
            ) : <div className="flex gap-2"><dt className="w-20 text-neutral-600">{t.store}</dt><dd className="font-medium">{to ?? from}</dd></div>}
            {orderNumber && <div className="flex gap-2"><dt className="w-20 text-neutral-600">{t.order}</dt><dd className="font-mono">{orderNumber}</dd></div>}
          </dl>
        </div>
        <div className="shrink-0 text-center text-[11px] text-neutral-600">
          <CodeImage type="qr" value={documentUrl(document.id)} label={t.qr.replace("{number}", document.number)} className="mb-1.5 size-[34mm]" />
          {transfer && p.scan}
        </div>
      </header>
      {document.notes && <p><span className="text-neutral-600">{t.notes}:</span> {document.notes}</p>}
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-[11px] tracking-wide text-neutral-500 uppercase">
            <th className={`${cell} w-16`}>{p.qty}</th>
            <th className={`${cell} w-36`}>{p.code}</th>
            <th className={cell}>{p.item}</th>
            {transfer && <th className={`${cell} w-20`}>{p.check}</th>}
          </tr>
        </thead>
        <tbody>
          {document.items.map(item => (
            <tr key={lineKey(item)} className="break-inside-avoid">
              <td className={`${cell} text-base font-semibold tabular-nums`}>{item.quantity}</td>
              <td className={`${cell} font-mono break-all`}>{item.sku}</td>
              <td className={cell}>{itemLabel(item)}</td>
              {transfer && <td className={cell}><span className="block size-4 border border-neutral-500" /></td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-right text-neutral-600">{unitsOf(document)}</p>
      {transfer && (
        <footer className="mt-10 grid break-inside-avoid grid-cols-2 gap-10 text-center text-[11px] text-neutral-600">
          <p className="border-t border-neutral-400 pt-1">{p.dispatched}</p>
          <p className="border-t border-neutral-400 pt-1">{p.received}</p>
        </footer>
      )}
    </article>
  )
}
