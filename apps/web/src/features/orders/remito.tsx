// Remito de entrega: vista previa en papel dentro del modal, emisión con número correlativo y
// impresión (o "Guardar como PDF" del navegador) de solo el documento. Sin precios.
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { FileText, Printer } from "lucide-react"
import type { Order, Seller } from "@/api/types"
import { Button } from "@/components/ui/button"
import labels from "@/data/labels.json"
import { formatPhone, plural } from "@/lib/format"
import { issueRemito, useRemito } from "@/lib/order-edits"
import { toast } from "@/lib/toast"
import copy from "./copy.json"

const t = copy.remito
const LONG = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" })
const SHORT = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })

/** "2026-11-24" → "martes 24 de noviembre". */
export function formatDeliveryDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number)
  return LONG.format(new Date(y, m - 1, d))
}

function Document({ order, seller, number, date }: { order: Order; seller: Seller; number: string | null; date: Date }) {
  const units = order.items.reduce((n, i) => n + i.quantity, 0)
  return (
    // Papel: blanco y tinta negra también en modo oscuro, como va a salir impreso.
    <article className="remito-doc mx-auto flex w-full max-w-[42rem] flex-col gap-5 rounded-md bg-white p-6 text-[13px] leading-snug text-neutral-900 shadow-sm ring-1 ring-black/10 sm:p-8">
      <header className="grid grid-cols-[1fr_auto_1fr] items-start gap-4 border-b border-neutral-300 pb-4">
        <div>
          <p className="text-base font-semibold">{seller.name}</p>
          <p className="text-neutral-600">{seller.zone}</p>
          <p className="text-neutral-600">{formatPhone(seller.phone)}</p>
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="grid size-11 place-items-center rounded border-2 border-neutral-900 text-xl font-bold">{t.letter}</span>
          <span className="text-[10px] text-neutral-500 uppercase">{t.noValid}</span>
        </div>
        <div className="text-right">
          <p className="text-base font-semibold tracking-wide uppercase">{t.doc}</p>
          <p>{t.number} <span className="font-mono">{number ?? <em className="text-neutral-500 not-italic">{t.pending}</em>}</span></p>
          <p>{t.date} {SHORT.format(date)}</p>
          <p className="text-neutral-600">{t.order} <span className="font-mono">{order.number}</span></p>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div>
          <h4 className="mb-1 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">{t.to}</h4>
          <p className="font-medium">{order.customerName}</p>
          <p>{formatPhone(order.customerPhone)}</p>
          {order.customerAddress && <p>{order.customerAddress}</p>}
        </div>
        <div>
          <h4 className="mb-1 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">{t.delivery}</h4>
          <p>{labels.deliveryMethod[order.deliveryMethod]}</p>
          {order.deliveryDate && <p>{formatDeliveryDate(order.deliveryDate)}{order.deliverySlot ? `, ${order.deliverySlot}` : ""}</p>}
        </div>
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
          {order.items.map(item => (
            <tr key={item.sku} className="border-b border-neutral-200 align-top">
              <td className="py-2 pr-3 tabular-nums">{item.quantity}</td>
              <td className="py-2 pr-3 font-mono text-[12px]">{item.sku}</td>
              <td className="py-2">{item.name}</td>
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

export function RemitoView({ order, seller, onBack }: { order: Order; seller: Seller; onBack: () => void }) {
  const remito = useRemito(order.number)
  const [printing, setPrinting] = useState(false)

  // Imprime una copia montada en <body>: el CSS de impresión (index.css) oculta todo lo demás.
  useEffect(() => {
    if (!printing) return
    const done = () => setPrinting(false)
    window.addEventListener("afterprint", done)
    const id = requestAnimationFrame(() => window.print())
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener("afterprint", done)
    }
  }, [printing])

  const issue = () => {
    const r = issueRemito(order.number)
    toast.success(t.issued.replace("{number}", r.number), { description: order.number })
  }

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/40 px-3 py-5 sm:px-6">
        <Document order={order} seller={seller} number={remito?.number ?? null} date={remito?.issuedAt ?? new Date()} />
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">
        <Button variant="ghost" onClick={onBack}>{t.back}</Button>
        {remito ? (
          <Button variant="primary" onClick={() => setPrinting(true)}><Printer />{t.print}</Button>
        ) : (
          <Button variant="primary" onClick={issue}><FileText />{t.issue}</Button>
        )}
      </footer>
      {printing && remito &&
        createPortal(
          <div id="remito-print">
            <Document order={order} seller={seller} number={remito.number} date={remito.issuedAt} />
          </div>,
          document.body,
        )}
    </>
  )
}
