// Remito de entrega: vista previa en papel dentro del modal, emisión con número correlativo y
// impresión (o "Guardar como PDF" del navegador) de solo el documento. Sin precios.
import { useState } from "react"
import { FileText, Printer } from "lucide-react"
import { getStores, useData } from "@/api"
import type { Order, Seller } from "@/api/types"
import { CodeImage } from "@/components/domain/code-image"
import { PrintPortal } from "@/components/domain/print-portal"
import { Button } from "@/components/ui/button"
import labels from "@/data/labels.json"
import { FormError } from "@/features/stock/panel-dialog"
import { orderUrl } from "@/lib/codes"
import { fill, formatPhone, plural } from "@/lib/format"
import { issueRemito } from "@/lib/orders"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { itemLabel, lineKey } from "./order-rules"
import { TOUCH, useSave } from "./order-utils"
import { can } from "@/lib/permissions"

const t = copy.remito
const LONG = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" })
const SHORT = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })

/** "2026-11-24" → "martes 24 de noviembre". */
export function formatDeliveryDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number)
  return LONG.format(new Date(y, m - 1, d))
}

function Document({ order, seller, store }: { order: Order; seller: Seller | undefined; store: string }) {
  const units = order.items.reduce((n, i) => n + i.quantity, 0)
  return (
    // Papel: blanco y tinta negra también en modo oscuro, como va a salir impreso.
    <article className="paper-doc mx-auto flex w-full max-w-[42rem] flex-col gap-5 rounded-md bg-white p-4 text-[13px] leading-snug text-neutral-900 shadow-sm ring-1 ring-black/10 sm:p-8">
      <header className="grid grid-cols-[1fr_auto_1fr] items-start gap-4 border-b border-neutral-300 pb-4">
        <div>
          <p className="text-base font-semibold">{seller?.name ?? store}</p>
          <p className="text-neutral-600">{seller?.zone}</p>
          {seller?.phone && <p className="text-neutral-600">{formatPhone(seller.phone)}</p>}
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="grid size-11 place-items-center rounded border-2 border-neutral-900 text-xl font-bold">{t.letter}</span>
          <span className="text-[10px] text-neutral-500 uppercase">{t.noValid}</span>
        </div>
        <div className="text-right">
          <p className="text-base font-semibold tracking-wide uppercase">{t.doc}</p>
          <p>{t.number} <span className="font-mono">{order.remito?.number ?? <em className="text-neutral-500 not-italic">{t.pending}</em>}</span></p>
          <p>{t.date} {SHORT.format(order.remito?.issuedAt ?? new Date())}</p>
          <p className="text-neutral-600">{t.order} <span className="font-mono">{order.number}</span></p>
        </div>
      </header>

      <section className="grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-3 sm:grid-cols-[1fr_1fr_auto] print:grid-cols-[1fr_1fr_auto]">
        <div>
          <h4 className="mb-1 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">{t.to}</h4>
          <p className="font-medium">{order.customerName}</p>
          {order.customerPhone && <p>{formatPhone(order.customerPhone)}</p>}
          {order.customerAddress && <p>{order.customerAddress}</p>}
        </div>
        <div className="max-sm:order-last max-sm:col-span-2 print:order-none print:col-span-1">
          <h4 className="mb-1 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">{t.delivery}</h4>
          <p>{labels.deliveryMethod[order.deliveryMethod]}</p>
          {order.deliveryDate && <p>{formatDeliveryDate(order.deliveryDate)}{order.deliverySlot ? `, ${order.deliverySlot}` : ""}</p>}
          <p>{t.store} {store}</p>
        </div>
        {/* Para abrir el pedido al preparar la entrega. */}
        <CodeImage type="qr" value={orderUrl(order.id)} label={fill(t.qr, { number: order.number })} className="size-24" />
      </section>

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-y border-neutral-300 text-left text-[11px] tracking-wide text-neutral-500 uppercase">
            <th className="w-16 py-1.5 pr-3 font-semibold">{t.qty}</th>
            <th className="w-28 py-1.5 pr-3 font-semibold">{t.code}</th>
            <th className="py-1.5 font-semibold">{t.item}</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item, index) => (
            <tr key={`${lineKey(item)} ${index}`} className="border-b border-neutral-200 align-top">
              <td className="py-2 pr-3 tabular-nums">{item.quantity}</td>
              <td className="py-2 pr-3 font-mono text-[12px]">{item.sku}</td>
              <td className="py-2">{itemLabel(item)}{item.bonus && <span className="text-neutral-600"> ({t.bonus})</span>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3} className="pt-2 text-right text-neutral-600">{plural(units, t.units[0], t.units[1])}</td>
          </tr>
        </tfoot>
      </table>

      <footer className="mt-6 grid grid-cols-3 gap-6 pt-2 text-center text-[11px] text-neutral-600">
        <p className="col-span-3 text-left text-[12px] font-medium text-neutral-900">{t.sign}</p>
        {[t.signature, t.clarification, t.dni].map(label => (
          <div key={label} className="flex flex-col gap-1 pt-8">
            <span className="border-t border-neutral-400" />
            {label}
          </div>
        ))}
      </footer>
    </article>
  )
}

export function RemitoView({ order, seller, onSaved, onBack }: { order: Order; seller: Seller | undefined; onSaved: (order: Order) => void; onBack: () => void }) {
  const store = useData(getStores).find(s => s.id === order.storeId)?.name ?? ""
  const { saving, error, save } = useSave()
  const [printing, setPrinting] = useState(false)

  const issue = async () => {
    const saved = await save(() => issueRemito(order.id))
    if (!saved?.remito) return
    toast.success(fill(t.issued, { number: saved.remito.number }), { description: saved.number })
    onSaved(saved)
    setPrinting(true)
  }
  const paper = <Document order={order} seller={seller} store={store} />

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/40 px-3 py-5 sm:px-6">{paper}</div>
      <footer className={cn("flex flex-wrap justify-end gap-2 border-t px-4 py-3 sm:px-5", TOUCH)}>
        {error && <div className="w-full"><FormError>{error}</FormError></div>}
        <Button variant="ghost" onClick={onBack}>{t.back}</Button>
        {order.remito ? (
          <Button variant="primary" className="max-sm:flex-1" onClick={() => setPrinting(true)}><Printer />{t.print}</Button>
        ) : can("fulfillment", "edit") && (
          <Button variant="primary" className="max-sm:flex-1" disabled={saving} onClick={issue}><FileText />{t.issue}</Button>
        )}
      </footer>
      {printing && order.remito && <PrintPortal onDone={() => setPrinting(false)}>{paper}</PrintPortal>}
    </>
  )
}
