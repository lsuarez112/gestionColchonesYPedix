// Detalle de un pedido en un modal centrado (en el teléfono sube desde abajo). Dentro del mismo diálogo
// se carga uno nuevo, se edita o se emite el remito, sin apilar modales.
import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { ArrowLeft, ArrowRight, Ban, Check, ExternalLink, FileText, MessageCircle, Pencil, Phone, Store as StoreIcon, TriangleAlert, Truck, User, X } from "lucide-react"
import { CURRENT_USER_ID, getAccount, getDocuments, getProducts, getStores, useData } from "@/api"
import type { Order, Seller } from "@/api/types"
import { SellerName } from "@/components/domain/seller-avatar"
import { DocumentStatusBadge, OrderStatusBadge, WaitChip } from "@/components/domain/status-badges"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import labels from "@/data/labels.json"
import { formatCurrency, formatDuration, formatPhone, formatShortDate, whatsappUrl } from "@/lib/format"
import { waitMinutes } from "@/lib/metrics"
import { setOrderStatus, updateOrder } from "@/lib/orders"
import { shortages, stockOf } from "@/lib/stock"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { OrderForm } from "./order-form"
import { OrderNote } from "./order-note"
import { coveringStore, isOpen, nextStatus } from "./order-rules"
import { fill, TOUCH, useSave } from "./order-utils"
import { formatDeliveryDate, RemitoView } from "./remito"

const t = copy.detail

/** Mensaje al vendedor a partir de la plantilla de Configuración. */
const buildNotice = (template: string, order: Order, seller: Seller) =>
  fill(template, {
    contact: seller.contactName,
    seller: seller.name,
    order: order.externalRef ?? order.number,
    customer: order.customerName,
    total: formatCurrency(order.total),
    wait: formatDuration(waitMinutes(order)),
  })

function Block({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-2", className)}>
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] items-baseline gap-3">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

type Mode = "view" | "edit" | "remito"

/** `open`: el pedido que se ve, "new" para cargar uno, o null (cerrado). */
export function OrderDialog({ open, sellers, onSaved, onClose }: {
  open: Order | "new" | null
  sellers: Map<string, Seller>
  /** Recibe el pedido como quedó guardado. */
  onSaved: (order: Order) => void
  onClose: () => void
}) {
  // Se conserva lo último que se vio para que el contenido no desaparezca durante la animación de cierre.
  const [shown, setShown] = useState(open)
  const [mode, setMode] = useState<Mode>("view")
  if (open && open !== shown) {
    const idOf = (v: Order | "new" | null) => (v === "new" ? v : v?.id)
    if (idOf(open) !== idOf(shown)) setMode("view")
    setShown(open)
  }
  const order = shown === "new" ? null : shown
  const seller = order ? sellers.get(order.sellerId) : undefined
  const form = shown === "new" || mode === "edit"
  const f = copy.form

  return (
    // Un toque afuera no tira lo que se está cargando.
    <Dialog open={!!open} onOpenChange={next => { if (!next) onClose() }} disablePointerDismissal={form}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "flex max-h-[min(90dvh,48rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl",
          // Teléfono: hoja que sube desde abajo, a todo el ancho; el formulario usa toda la altura.
          "max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]",
          form && "max-sm:h-[96dvh] max-sm:max-h-none",
        )}
      >
        <header className={cn("relative flex flex-col gap-1 border-b px-4 pt-4 pr-14 pb-3 sm:px-5", TOUCH)}>
          <div className="flex items-center gap-2">
            {order && mode !== "view" && (
              <Button variant="ghost" size="icon-sm" className="-my-2 -ml-2" aria-label={f.back} onClick={() => setMode("view")}>
                <ArrowLeft />
              </Button>
            )}
            <DialogTitle className="text-lg font-semibold">
              {!order ? f.newTitle : mode === "edit" ? f.editTitle : mode === "remito" ? copy.remito.title : t.title}
              {order && <span className="font-mono text-base font-medium"> {order.number}</span>}
            </DialogTitle>
          </div>
          <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem]">
            {!order ? f.newDescription : mode === "edit" ? f.editDescription : mode === "remito" ? copy.remito.description : (
              <>
                <span>{formatShortDate(order.createdAt)}</span>
                {seller && <><span aria-hidden="true">·</span><SellerName seller={seller} className="text-foreground" /></>}
              </>
            )}
          </DialogDescription>
          <DialogClose render={<Button variant="ghost" size="icon-sm" className="absolute top-2 right-2" aria-label={t.close} />}>
            <X />
          </DialogClose>
        </header>

        {shown === "new" ? (
          <OrderForm onSaved={onSaved} onBack={onClose} />
        ) : order && mode === "edit" ? (
          <OrderForm order={order} onSaved={saved => { onSaved(saved); setMode("view") }} onBack={() => setMode("view")} />
        ) : order && mode === "remito" ? (
          <RemitoView order={order} seller={seller} onSaved={onSaved} onBack={() => setMode("view")} />
        ) : (
          order && <Detail key={order.id} order={order} seller={seller} setMode={setMode} onSaved={onSaved} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function Detail({ order, seller, setMode, onSaved }: { order: Order; seller: Seller | undefined; setMode: (mode: Mode) => void; onSaved: (order: Order) => void }) {
  const { settings, users } = useData(getAccount)
  const products = useData(getProducts)
  const stores = useData(getStores)
  const documents = useData(getDocuments)
  const { saving, save } = useSave()
  const [cancelling, setCancelling] = useState(false)

  const open = isOpen(order)
  const mine = order.claimedBy === CURRENT_USER_ID
  const storeName = (id: string) => stores.find(s => s.id === id)?.name ?? id
  const store = storeName(order.storeId)
  const missing = shortages(order, products)
  const transfers = documents.filter(d => d.orderId === order.id)
  const next = nextStatus(order)
  const drops = !order.stockOut && (next === "dispatched" || next === "delivered")

  // Otra tienda del vendedor que tenga todo.
  const otherStores = seller?.storeIds.filter(id => id !== order.storeId && stores.find(s => s.id === id)?.active) ?? []
  const covering = coveringStore(otherStores, order.items, (sku, id) => {
    const product = products.find(p => p.sku === sku)
    return product ? stockOf(product, id).available : 0
  })

  const run = async (action: () => Promise<Order>, done: string) => {
    const saved = await save(action)
    if (!saved) return
    toast.success(done, { description: saved.number })
    setCancelling(false)
    onSaved(saved)
  }
  const step = next as keyof typeof t.steps | null

  return (
    <>
      <div className={cn("flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 py-4 text-sm sm:px-5", TOUCH)}>
        <div className="flex flex-wrap items-center gap-1.5">
          <OrderStatusBadge status={order.status} />
          {order.status === "pending" && <WaitChip order={order} settings={settings} />}
          {order.claimedBy && <Badge variant="neutral"><User />{mine ? t.claimedByYou : `${t.claimedBy} ${users.find(u => u.id === order.claimedBy)?.name ?? ""}`}</Badge>}
          {order.remito && <Badge variant="neutral"><FileText />{fill(t.remitoIssued, { number: order.remito.number, date: formatShortDate(order.remito.issuedAt) })}</Badge>}
        </div>

        {missing.length > 0 && (
          <div className="flex flex-col gap-2.5 rounded-lg bg-warning-soft p-3 text-warning-ink">
            <p className="flex gap-2.5 text-[0.8125rem]">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <span>
                <b className="block font-medium">{fill(t.shortageTitle, { store })}</b>
                {missing.map(m => `${fill(t.missing[m.missing === 1 ? 0 : 1], { count: m.missing })} ${m.name}`).join(" · ")}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="warning" nativeButton={false} render={<Link to={`/documentos?nuevo=transfer&pedido=${order.id}`} />}><Truck />{t.askTransfer}</Button>
              {covering ? (
                <Button variant="outline" className="text-foreground" disabled={saving} onClick={() => run(() => updateOrder(order.id, { storeId: covering }), fill(t.moved, { store: storeName(covering) }))}>
                  <StoreIcon />{fill(t.moveTo, { store: storeName(covering) })}
                </Button>
              ) : otherStores.length > 0 && (
                <Button variant="outline" className="text-foreground" onClick={() => setMode("edit")}><StoreIcon />{t.changeStore}</Button>
              )}
            </div>
          </div>
        )}

        {transfers.length > 0 && (
          <Block title={t.transfers}>
            <ul className="flex flex-col gap-1">
              {transfers.map(d => (
                <li key={d.id}>
                  <Link to={`/documentos?documento=${d.id}`} className="-mx-2 flex min-h-11 items-center gap-2 rounded-lg px-2 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50">
                    <span className="min-w-0 flex-1">
                      <span className="font-mono text-[0.8125rem]">{d.number}</span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <span className="truncate">{d.fromStoreId && storeName(d.fromStoreId)}</span><ArrowRight className="size-3 shrink-0" /><span className="truncate">{d.toStoreId && storeName(d.toStoreId)}</span>
                      </span>
                    </span>
                    <DocumentStatusBadge status={d.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </Block>
        )}

        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          <Block title={t.products}>
            <ul className="flex flex-col gap-2.5">
              {order.items.map(item => {
                const lack = missing.find(m => m.sku === item.sku)?.missing
                return (
                  <li key={item.sku} className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <b className="font-semibold tabular-nums">{item.quantity}</b> × {item.name}
                      <span className="block text-xs text-muted-foreground">
                        <span className="font-mono">{item.sku}</span> · {formatCurrency(item.price)} c/u
                      </span>
                      {open && !order.stockOut && (
                        <span className={cn("flex items-center gap-1 text-xs", lack ? "font-medium text-warning-ink" : "text-accept-ink")}>
                          {lack ? <TriangleAlert className="size-3" /> : <Check className="size-3" />}
                          {lack ? fill(t.missing[lack === 1 ? 0 : 1], { count: lack }) : t.onHand}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatCurrency(item.price * item.quantity)}</span>
                  </li>
                )
              })}
            </ul>
            <Separator />
            <p className="flex items-baseline justify-between gap-3 font-medium">
              <span>{t.total}</span>
              <span className="tabular-nums">{formatCurrency(order.total)}</span>
            </p>
          </Block>

          <div className="flex flex-col gap-5">
            <Block title={t.delivery}>
              <dl className="flex flex-col gap-1.5">
                <Row term={t.store}>{store}</Row>
                <Row term={t.delivery}>{labels.deliveryMethod[order.deliveryMethod]}</Row>
                {order.customerAddress && (
                  <Row term={t.address}>
                    <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.customerAddress)}`} target="_blank" rel="noopener noreferrer" className="underline decoration-foreground/30 underline-offset-4 max-md:inline-block max-md:py-1">
                      {order.customerAddress}
                    </a>
                  </Row>
                )}
                <Row term={t.date}>{order.deliveryDate ? formatDeliveryDate(order.deliveryDate) : <span className="text-muted-foreground">{t.noDate}</span>}</Row>
                {order.deliverySlot && <Row term={t.slot}>{order.deliverySlot}</Row>}
                <Row term={t.payment}>{labels.paymentMethod[order.paymentMethod]}</Row>
              </dl>
            </Block>
            <Block title={t.customer}>
              <p>{order.customerName}</p>
              {order.customerPhone && (
                <span className="flex flex-wrap gap-2">
                  <Button variant="outline" nativeButton={false} render={<a href={`tel:+${order.customerPhone}`} />}>
                    <Phone />{formatPhone(order.customerPhone)}
                  </Button>
                  <Button
                    variant="accept-soft"
                    nativeButton={false}
                    render={<a href={whatsappUrl(order.customerPhone, fill(t.customerMessage, { name: order.customerName.split(" ")[0], seller: seller?.name ?? "", order: order.number }))} target="_blank" rel="noopener noreferrer" />}
                  >
                    <MessageCircle />{t.whatsappCustomer}
                  </Button>
                </span>
              )}
            </Block>
            <Block title={copy.note.title}>
              <OrderNote order={order} variant="block" onSaved={onSaved} />
            </Block>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t pt-4">
          {order.status !== "cancelled" && <Button variant="outline" onClick={() => setMode("edit")}><Pencil />{t.edit}</Button>}
          {open && (
            <Button variant="edit-soft" disabled={saving} onClick={() => run(() => updateOrder(order.id, { claimedBy: mine ? null : CURRENT_USER_ID }), mine ? t.releaseToast : t.claimToast)}>
              <User />{mine ? t.release : t.claim}
            </Button>
          )}
          {order.source === "pedix" && seller?.phone && order.status === "pending" && (
            <Button variant="accept-soft" nativeButton={false} render={<a href={whatsappUrl(seller.phone, buildNotice(settings.orderTemplate, order, seller))} target="_blank" rel="noopener noreferrer" />}>
              <MessageCircle />{t.notify}
            </Button>
          )}
          {/* PENDIENTE: confirmar con Pedix la ruta real del detalle de un pedido. */}
          {order.source === "pedix" && seller?.adminUrl && order.externalRef && (
            <Button variant="outline" nativeButton={false} render={<a href={`${seller.adminUrl}/pedidos/${encodeURIComponent(order.externalRef)}`} target="_blank" rel="noopener noreferrer" />}>
              {t.openInPedix}<ExternalLink />
            </Button>
          )}
          {order.status !== "cancelled" && !cancelling && (
            <Button variant="delete-soft" className="sm:ml-auto" onClick={() => setCancelling(true)}><Ban />{copy.cancelOrder.label}</Button>
          )}
        </div>
      </div>

      <footer className={cn("flex flex-col gap-2.5 border-t px-4 py-3 sm:px-5", TOUCH)}>
        {cancelling ? (
          <CancelConfirm
            text={[
              fill(order.stockOut ? copy.cancelOrder.return : copy.cancelOrder.release, { store }),
              transfers.some(d => d.status === "pending" || d.status === "in_transit") && copy.cancelOrder.transfer,
              copy.cancelOrder.final,
            ].filter(Boolean).join(" ")}
            title={fill(copy.cancelOrder.title, { number: order.number })}
            saving={saving}
            onKeep={() => setCancelling(false)}
            onCancel={() => run(() => setOrderStatus(order.id, "cancelled"), copy.cancelOrder.toast)}
          />
        ) : (
          <>
            {step && (
              <p className="text-[0.8125rem] text-muted-foreground text-pretty">
                {fill(drops ? t.stock.drops : order.stockOut ? t.stock.out : t.stock.reserved, { store })}
              </p>
            )}
            <div className="flex gap-2 sm:justify-end">
              <Button variant="outline" className={cn(!step && "max-sm:flex-1")} onClick={() => setMode("remito")}><FileText />{t.remito}</Button>
              {step && (
                <Button variant="primary" className="px-4 max-sm:flex-1" disabled={saving} onClick={() => run(() => setOrderStatus(order.id, step), t.done[step])}>
                  {step === "dispatched" ? <Truck /> : <Check />}{t.steps[step]}
                </Button>
              )}
            </div>
          </>
        )}
      </footer>
    </>
  )
}

function CancelConfirm({ title, text, saving, onKeep, onCancel }: { title: string; text: string; saving: boolean; onKeep: () => void; onCancel: () => void }) {
  return (
    <div role="alertdialog" aria-label={title} aria-describedby="cancel-text" className="flex flex-col gap-2.5">
      <p className="text-[0.8125rem] text-pretty">
        <b className="block text-sm font-semibold">{title}</b>
        <span id="cancel-text">{text}</span>
      </p>
      <div className="flex gap-2 sm:justify-end">
        <Button autoFocus variant="neutral" className="max-sm:flex-1" onClick={onKeep}>{copy.cancelOrder.keep}</Button>
        <Button variant="delete" className="max-sm:flex-1" disabled={saving} onClick={onCancel}><Ban />{copy.cancelOrder.label}</Button>
      </div>
    </div>
  )
}
