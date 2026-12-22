// Pedidos que llegaron de Pedix y no se pudieron pasar solos: falta la cuenta, un artículo u otro dato.
import { useState } from "react"
import { Link } from "react-router"
import { getPedixInbox, getProducts, mutate, type PedixPendingOrder, type Product, type ProductVariant, useData } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { Button } from "@/components/ui/button"
import { FormDialog } from "@/features/settings/form-dialog"
import { fill, formatCurrency } from "@/lib/format"
import { markOwnOrder } from "@/lib/orders"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { ProductPicker } from "./product-picker"

const t = copy.pedix

const importOrder = async (order: PedixPendingOrder, links: { productId: string; presentation: string; sku: string }[] = []) => {
  const { number } = await mutate<{ number: string }>("POST", `/pedix/inbox/${order.id}/import`, { links })
  markOwnOrder(number)
  toast.success(fill(t.imported, { number }))
}

export function PedixInbox() {
  const { orders, unreadable } = useData(getPedixInbox)
  const [linking, setLinking] = useState<PedixPendingOrder | null>(null)
  const [dismissing, setDismissing] = useState<PedixPendingOrder | null>(null)

  return (
    <>
      {unreadable.length > 0 && (
        <p role="status" className="mb-4 rounded-lg bg-warning-soft px-3 py-2.5 text-sm text-warning-ink">
          {fill(unreadable.length === 1 ? t.unreadable[0] : t.unreadable[1], { count: unreadable.length })}
        </p>
      )}
      {orders.length > 0 && (
        <ContentCard tour="pedix-inbox" title={t.title} description={t.description} className="mb-4">
          <ul className="divide-y">
            {orders.map(order => <PendingRow key={order.id} order={order} onLink={() => setLinking(order)} onDismiss={() => setDismissing(order)} />)}
          </ul>
        </ContentCard>
      )}
      {linking && <LinkDialog order={linking} onClosed={() => setLinking(null)} />}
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

function PendingRow({ order, onLink, onDismiss }: { order: PedixPendingOrder; onLink: () => void; onDismiss: () => void }) {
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
      {can("orders", "edit") && (
        <div className="flex gap-2 *:h-11 *:flex-1 md:*:h-9 md:*:flex-none">
          {!order.sellerId && can("sellers", "edit") ? (
            <Button variant="primary" nativeButton={false} render={<Link to="/configuracion?seccion=pedix" />}>{t.linkAccount}</Button>
          ) : order.items.some(i => !i.sku) && order.sellerId ? (
            <Button variant="primary" onClick={onLink}>{t.linkProducts}</Button>
          ) : (
            <Button variant="outline" disabled={saving} onClick={retry}>{t.retry}</Button>
          )}
          <Button variant="ghost" onClick={onDismiss}>{t.dismiss}</Button>
        </div>
      )}
    </li>
  )
}

const keyOf = (item: { productId: string; presentation: string }) => JSON.stringify([item.productId, item.presentation])

function LinkDialog({ order, onClosed }: { order: PedixPendingOrder; onClosed: () => void }) {
  const products = useData(getProducts)
  const [chosen, setChosen] = useState<Record<string, { product: Product; variant?: ProductVariant } | undefined>>({})
  // Un producto repetido en el pedido se vincula una sola vez.
  const missing = [...new Map(order.items.filter(i => !i.sku).map(i => [keyOf(i), i])).values()]

  const save = async () => {
    const links = missing.map(item => {
      const pick = chosen[keyOf(item)]
      if (!pick) throw new Error(t.choose)
      return { productId: item.productId, presentation: item.presentation, sku: pick.product.sku, variantId: pick.variant?.id ?? null }
    })
    await importOrder(order, links)
  }

  return (
    <FormDialog title={fill(t.dialogTitle, { number: order.pedixOrderId })} description={t.dialogDescription} submitLabel={t.save} onSubmit={save} onClosed={onClosed}>
      {missing.map(item => {
        const key = keyOf(item)
        const pick = chosen[key]
        return (
          <div key={key} role="group" aria-label={item.name} className="flex flex-col gap-2">
            <p className="text-sm font-medium break-words">{item.name}</p>
            {pick ? (
              <div className="flex items-center gap-3 rounded-lg bg-muted/60 px-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1 break-words">
                  {pick.product.name}{pick.variant && ` · ${pick.variant.name}`} <span className="text-muted-foreground">{pick.product.sku}</span>
                </span>
                <Button type="button" variant="ghost" className="h-11" onClick={() => setChosen(c => ({ ...c, [key]: undefined }))}>{t.change}</Button>
              </div>
            ) : (
              <ProductPicker products={products} available={() => null} invalid={false} onAdd={(product, variant) => { setChosen(c => ({ ...c, [key]: { product, variant } })); return 1 }} />
            )}
          </div>
        )
      })}
    </FormDialog>
  )
}
