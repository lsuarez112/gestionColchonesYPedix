// Pedidos que llegaron de Pedix y no se pudieron pasar solos: falta un artículo u otro dato.
import { useState } from "react"
import { Link } from "react-router"
import { Braces, Link2 } from "lucide-react"
import { getPedixInbox, mutate, type PedixPendingOrder, useData } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { Button } from "@/components/ui/button"
import { FormDialog } from "@/features/settings/form-dialog"
import { fill, formatCurrency, formatDayMonth, formatTime } from "@/lib/format"
import { markOwnOrder } from "@/lib/orders"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { missingProducts } from "./missing-products"
import { linkProductsLink } from "./order-utils"
import { PedixMessagesDialog, type PedixSource } from "./pedix-messages"

const t = copy.pedix

/** Cuántos mensajes ilegibles se pueden abrir desde el aviso: con los primeros alcanza para saber qué pasa. */
const UNREADABLE_SHOWN = 5

const importOrder = async (order: PedixPendingOrder) => {
  const { number } = await mutate<{ number: string }>("POST", `/pedix/inbox/${order.id}/import`)
  markOwnOrder(number)
  toast.success(fill(t.imported, { number }))
}

export function PedixInbox() {
  const { orders, unreadable } = useData(getPedixInbox)
  const [viewing, setViewing] = useState<PedixSource | null>(null)
  const missing = missingProducts(orders).length
  const [dismissing, setDismissing] = useState<PedixPendingOrder | null>(null)

  return (
    <>
      {unreadable.length > 0 && (
        <div role="status" className="mb-4 flex flex-col gap-2 rounded-lg bg-warning-soft px-3 py-2.5 text-sm text-warning-ink">
          <p>{fill(unreadable.length === 1 ? t.unreadable[0] : t.unreadable[1], { count: unreadable.length })}</p>
          <div className="flex flex-wrap gap-2">
            {unreadable.slice(0, UNREADABLE_SHOWN).map(m => (
              <Button key={m.id} variant="outline" className="h-11 md:h-8" onClick={() => setViewing(`event=${m.id}`)}>
                <Braces />{fill(t.seeUnreadable, { date: formatDayMonth(m.receivedAt), time: formatTime(m.receivedAt) })}
              </Button>
            ))}
          </div>
        </div>
      )}
      {orders.length > 0 && (
        <ContentCard
          tour="pedix-inbox"
          title={t.title}
          description={t.description}
          className="mb-4"
          actions={missing > 0 && can("orders", "edit") && (
            <Button variant="primary" className="h-11 md:h-9" nativeButton={false} render={<Link to={linkProductsLink} />}>
              <Link2 />{fill(missing === 1 ? t.linkProducts[0] : t.linkProducts[1], { count: missing })}
            </Button>
          )}
        >
          <ul className="divide-y">
            {orders.map(order => <PendingRow key={order.id} order={order} onView={() => setViewing(`inbox=${order.id}`)} onDismiss={() => setDismissing(order)} />)}
          </ul>
        </ContentCard>
      )}
      {viewing && <PedixMessagesDialog source={viewing} onClosed={() => setViewing(null)} />}
      {dismissing && (
        <FormDialog
          title={fill(t.dismissTitle, { number: dismissing.pedixOrderId })}
          description={t.dismissDescription}
          submitLabel={t.dismiss}
          onSubmit={async () => {
            await mutate("POST", `/pedix/inbox/${dismissing.id}/dismiss`)
            toast.success(t.dismissed)
          }}
          onClosed={() => setDismissing(null)}
        >
          <ul className="list-disc pl-5 text-sm">{dismissing.items.map((item, i) => <li key={i}>{item.name}</li>)}</ul>
        </FormDialog>
      )}
    </>
  )
}

function PendingRow({ order, onView, onDismiss }: { order: PedixPendingOrder; onView: () => void; onDismiss: () => void }) {
  const [saving, setSaving] = useState(false)
  const retry = async () => {
    setSaving(true)
    try {
      await importOrder(order)
    } catch (e) {
      toast.error((e as Error).message)
    }
    setSaving(false)
  }

  return (
    <li className="flex flex-col gap-3 py-3 md:flex-row md:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium break-words">
          {fill(t.order, { number: order.pedixOrderId, customer: order.customerName ?? t.noCustomer })}
          {order.total !== null && <span className="font-normal text-muted-foreground tabular-nums"> · {formatCurrency(order.total)}</span>}
        </p>
        <ul className="text-[0.8125rem] break-words text-muted-foreground">{order.problems.map(p => <li key={p}>{p}</li>)}</ul>
      </div>
      <div className="flex gap-2 *:h-11 *:flex-1 md:*:h-9 md:*:flex-none">
        <Button variant="outline" onClick={onView}><Braces />{t.json.open}</Button>
        {can("orders", "edit") && (
          <>
            {/* Con artículos sin vincular, reintentar no cambia nada. */}
            {order.items.every(i => i.sku) && <Button variant="outline" disabled={saving} onClick={retry}>{t.retry}</Button>}
            <Button variant="ghost" onClick={onDismiss}>{t.dismiss}</Button>
          </>
        )}
      </div>
    </li>
  )
}
