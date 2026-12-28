// Detalle de un pedido en un modal centrado (en el teléfono sube desde abajo). Dentro del mismo diálogo
// se carga uno nuevo o se emite el remito, sin apilar modales. Editar es una página aparte (edit-page.tsx).
import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { SlotField } from "./slot-field"
import { ArrowLeft, ArrowRight, Ban, CalendarDays, Check, CircleCheck, Copy, Ellipsis, ExternalLink, FileText, FlaskConical, Hourglass, Link2, PackageX, Pencil, Phone, Plus, RefreshCw, Store as StoreIcon, TriangleAlert, Truck, User, X } from "lucide-react"
import { AnimatePresence, m } from "motion/react"
import { WhatsAppIcon } from "@/components/domain/whatsapp-icon"
import { CURRENT_USER_ID, getAccount, getDocuments, getPaymentLinks, getProducts, getStores, useData } from "@/api"
import type { Order, Seller } from "@/api/types"
import { OrderSeller } from "@/components/domain/seller-avatar"
import { DocumentStatusBadge, OrderStatusBadge } from "@/components/domain/status-badges"
import { Input } from "@/components/ui/input"
import { RollingNumber } from "@/components/domain/rolling-number"
import { TruncatedText } from "@/components/domain/truncated-text"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import labels from "@/data/labels.json"
import paymentsCopy from "@/features/payments/copy.json"
import { LinkForm } from "@/features/payments/link-form"
import { LinkList } from "@/features/payments/link-list"
import { isPayable } from "@/features/payments/payments"
import { FormError, PanelBlock } from "@/features/stock/panel-dialog"
import { stockProblem } from "@/features/stock/stock-utils"
import { fill, formatCurrency, formatPhone, formatShortDate, formatSince, whatsappUrl } from "@/lib/format"
import { isOverdue, waitMinutes } from "@/lib/metrics"
import { setOrderStatus, updateOrder } from "@/lib/orders"
import { can } from "@/lib/permissions"
import { shortages, stockOf } from "@/lib/stock"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { paymentLabel } from "@/lib/payment-label"
import copy from "./copy.json"
import { OrderNoteField } from "./order-note"
import { coveringStore, isOpen, lineKey, nextStatus } from "./order-rules"
import { editLink, TOUCH, useSave, type OrderMode } from "./order-utils"
import { customerMessage, orderText } from "./order-text"
import { formatDeliveryDate, RemitoView } from "./remito"
import { ProductPhoto } from "@/features/catalog/product-photo"

const t = copy.detail
/** Artículos con faltante que se nombran en el aviso. */
const MISSING_SHOWN = 3

/** Mensaje al vendedor a partir de la plantilla de Configuración. */
const buildNotice = (template: string, order: Order, seller: Seller) =>
  fill(template, {
    contact: seller.contactName,
    seller: seller.name,
    order: order.externalRef ?? order.number,
    customer: order.customerName,
    total: formatCurrency(order.total),
    wait: formatSince(waitMinutes(order)),
  })


function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] items-baseline gap-3">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}

/** `open`: el pedido que se ve, o null (cerrado). */
export function OrderDialog({ open, mode: openMode, onMode: setMode, sellers, onSaved, onClose }: {
  open: Order | null
  mode: OrderMode
  onMode: (mode: OrderMode) => void
  sellers: Map<string, Seller>
  /** Recibe el pedido como quedó guardado. */
  onSaved: (order: Order) => void
  onClose: () => void
}) {
  // Se conserva lo último que se vio para que el contenido no desaparezca durante la animación de cierre.
  const [shown, setShown] = useState(open)
  const [mode, setShownMode] = useState(openMode)
  if (open && open !== shown) setShown(open)
  if (open && openMode !== mode) setShownMode(openMode)
  const order = shown
  const seller = order ? sellers.get(order.sellerId ?? "") : undefined
  const f = copy.form
  const { settings } = useData(getAccount)
  const late = !!order && isOverdue(order, settings)

  return (
    <Dialog open={!!open} onOpenChange={next => { if (!next) onClose() }}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          // Una sola columna: se lee como se atiende. El remito necesita el ancho de la hoja.
          "flex max-h-[min(90dvh,48rem)] flex-col gap-0 overflow-hidden p-0",
          mode === "remito" ? "sm:max-w-3xl" : "sm:max-w-xl",
          // Teléfono: hoja que sube desde abajo, a todo el ancho; el formulario usa toda la altura.
          "max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]",
        )}
      >
        <header className={cn("relative flex flex-col gap-1 border-b px-4 pt-4 pr-14 pb-3 sm:px-5", TOUCH)}>
          <div className="flex items-center gap-2">
            {order && mode !== "ver" && (
              <Button variant="ghost" size="icon-sm" className="-my-2 -ml-2" aria-label={f.back} onClick={() => setMode("ver")}>
                <ArrowLeft />
              </Button>
            )}
            <DialogTitle className="text-lg font-semibold">
              {!order ? null : mode === "remito" ? copy.remito.title : mode === "cobro" ? paymentsCopy.newTitle : t.title}
              {order && <span className="font-mono text-base font-medium"> {order.number}</span>}
              {order && mode === "ver" && <span className="font-normal text-muted-foreground"> · {order.customerName}</span>}
            </DialogTitle>
          </div>
          <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem]">
            {!order ? null : mode === "remito" ? copy.remito.description : mode === "cobro" ? order.customerName : (
              <>
                {(seller || order.sellerId === null) && <><OrderSeller order={order} seller={seller} className="max-w-full text-foreground" /><span aria-hidden="true">·</span></>}
                {/* Qué mide la espera, dicho entero: "Sin confirmar hace 7 días". */}
                {order.status === "pending"
                  ? <span className={cn(late && "font-medium text-delete-ink")}>{fill(t.since, { time: formatSince(waitMinutes(order)) })}</span>
                  : <span>{formatShortDate(order.createdAt)}</span>}
              </>
            )}
          </DialogDescription>
          <DialogClose render={<Button variant="ghost" size="icon" className="absolute top-2 right-2 size-11" aria-label={t.close} />}>
            <X />
          </DialogClose>
        </header>

        {order && mode === "remito" ? (
          <RemitoView order={order} seller={seller} onSaved={onSaved} onBack={() => setMode("ver")} />
        ) : order && mode === "cobro" && can("payments", "edit") && order.status !== "cancelled" ? (
          <OrderLinkForm key={order.id} order={order} onBack={() => setMode("ver")} />
        ) : (
          order && <Detail key={order.id} order={order} seller={seller} setMode={setMode} onSaved={onSaved} />
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Propone lo que falta cobrar: el total menos lo ya pagado con otros links, sin sus recargos. */
function OrderLinkForm({ order, onBack }: { order: Order; onBack: () => void }) {
  const links = useData(getPaymentLinks).filter(l => l.orderId === order.id)
  const paid = links.filter(l => l.status === "paid" && !l.test).reduce((sum, l) => sum + l.amount, order.externalPaid)
  // Con uno activo, el nuevo lo reemplaza: el cliente no puede pagar dos veces.
  const active = links.find(l => l.status === "active")
  return <LinkForm order={order} due={Math.max(0, Math.round((order.total - paid) * 100) / 100)} replaces={active} onBack={onBack} />
}

function Detail({ order, seller, setMode, onSaved }: { order: Order; seller: Seller | undefined; setMode: (mode: OrderMode) => void; onSaved: (order: Order) => void }) {
  const { settings, users } = useData(getAccount)
  const products = useData(getProducts)
  const stores = useData(getStores)
  const documents = useData(getDocuments)
  const { saving, error, save } = useSave()
  const [cancelling, setCancelling] = useState(false)
  const [unpaidAsk, setUnpaidAsk] = useState(false)
  const editable = can("orders", "edit")

  const open = isOpen(order)
  const mine = order.claimedBy === CURRENT_USER_ID
  const storeName = (id: string) => stores.find(s => s.id === id)?.name ?? id
  const store = storeName(order.storeId)
  const missing = shortages(order, products)
  const hidden = missing.length - MISSING_SHOWN
  const transfers = documents.filter(d => d.orderId === order.id)
  const links = useData(getPaymentLinks).filter(l => l.orderId === order.id)
  const next = nextStatus(order)
  const drops = !order.stockOut && (next === "dispatched" || next === "delivered")

  // Otra tienda del vendedor (o cualquiera, si no tiene) que tenga todo.
  const otherStores = (order.sellerId === null ? stores.map(s => s.id) : (seller?.storeIds ?? [])).filter(id => id !== order.storeId && stores.find(s => s.id === id)?.active)
  const covering = coveringStore(otherStores, order.items, (item, id) => {
    const product = products.find(p => p.sku === item.sku)
    return product ? stockOf(product, id, item.variantId).available : 0
  })

  const run = async (action: () => Promise<Order>, done: string) => {
    const saved = await save(action)
    if (!saved) return
    toast.success(done, { description: saved.number })
    setCancelling(false)
    setUnpaidAsk(false)
    onSaved(saved)
  }

  // Pago: lo cobrado por Pedix y con links reales, lo que falta, y el link que se puede pagar ahora.
  const paid = links.filter(l => l.status === "paid" && !l.test).reduce((sum, l) => sum + l.amount, order.externalPaid)
  const due = Math.max(0, Math.round((order.total - paid) * 100) / 100)
  const active = links.find(l => l.status === "active")
  // Un link por otro monto que el que falta cobrar ya no sirve: se reemplaza, no se suma otro.
  const outdated = !!active && Math.abs(active.amount - due) >= 0.01
  const payUrl = active && !outdated ? active.url : undefined
  const byLink = order.paymentMethod === "mercado_pago"
  const pedixStatus = order.externalPaymentStatus
  // El cliente tiene cómo pagar por Pedix: otro link no es lo que sigue, y podría pagar dos veces.
  const pedixCharges = due > 0 && (pedixStatus === "PENDING" || (pedixStatus === "UNPAID" && !!order.externalPaymentMethod?.endsWith("_LINK")))
  const step = next as keyof typeof t.steps | null
  const canEdit = editable && order.status !== "cancelled"
  // Mover el pedido por sus pasos, cancelarlo y cobrarlo son permisos aparte de editarlo.
  const canStep = can("fulfillment", "edit")
  const canCancel = can("cancel", "edit") && order.status !== "cancelled"
  const canPay = can("payments", "edit") && order.status !== "cancelled"
  // Mientras falte cobrar por Mercado Pago, lo que sigue es mandar un link correcto; confirmar queda como segunda opción.
  const awaitingPay = byLink && order.status === "pending" && due > 0
  const canNotify = order.source === "pedix" && !!seller?.phone && order.status === "pending"
  const pedixUrl = order.externalUrl
  // Pedix informó otro total: casi siempre es el envío que no se sumó.
  const gap = order.externalTotal === null ? 0 : Math.round((order.externalTotal - order.total) * 100) / 100
  const shippingGap = gap > 0 && order.shippingCost === 0 && !order.shippingFree && order.deliveryMethod === "delivery"

  const copyOrder = () => copyText(orderText(order, { store, payUrl }), t.copied, t.copyFailed, order.number)

  return (
    <>
      <div className={cn("flex min-h-0 flex-1 flex-col divide-y overflow-y-auto overscroll-contain px-4 text-sm sm:px-5 *:py-4", TOUCH)}>
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <OrderStatusBadge status={order.status} />
              {order.claimedBy && <Badge variant="neutral"><User />{mine ? t.claimedByYou : `${t.claimedBy} ${users.find(u => u.id === order.claimedBy)?.name ?? ""}`}</Badge>}
              {order.externalCancelledAt && <Badge variant="neutral"><Ban />{t.cancelledInPedix}</Badge>}
              {order.remito && <Badge variant="neutral"><FileText />{fill(t.remitoIssued, { number: order.remito.number, date: formatShortDate(order.remito.issuedAt) })}</Badge>}
            </div>
            {(canEdit || canCancel || canNotify || pedixUrl) && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="-my-1.5 -mr-1.5 max-md:-my-3 max-md:-mr-3 max-md:size-11" disabled={saving} aria-label={fill(copy.actions, { number: order.number })} />}>
                  <Ellipsis />
                </DropdownMenuTrigger>
                {/* Confirmar la cancelación se queda con el foco: si no, el menú lo devuelve a su botón. */}
                <DropdownMenuContent align="end" className="w-52 max-md:[&_[role=menuitem]]:min-h-11" finalFocus={!cancelling}>
                  {canEdit && <DropdownMenuItem render={<Link to={editLink(order.id)} />}><Pencil />{t.edit}</DropdownMenuItem>}
                  {editable && open && (
                    <DropdownMenuItem onClick={() => run(() => updateOrder(order.id, { claimedBy: mine ? null : CURRENT_USER_ID }), mine ? t.releaseToast : t.claimToast)}>
                      <User />{mine ? t.release : t.claim}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => void copyOrder()}><Copy />{t.copyOrder}</DropdownMenuItem>
                  {canNotify && (
                    <DropdownMenuItem render={<a href={whatsappUrl(seller.phone, buildNotice(settings.orderTemplate, order, seller))} target="_blank" rel="noopener noreferrer" />}>
                      <WhatsAppIcon />{t.notify}
                    </DropdownMenuItem>
                  )}
                  {pedixUrl && <DropdownMenuItem render={<a href={pedixUrl} target="_blank" rel="noopener noreferrer" />}><ExternalLink />{t.openInPedix}</DropdownMenuItem>}
                  {canCancel && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onClick={() => setCancelling(true)}><Ban />{copy.cancelOrder.label}</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          {order.externalCancelledAt && order.status !== "cancelled" && <Notice text={t.cancelledShipped}>{null}</Notice>}

          {gap !== 0 && (
            <Notice
              text={[
                fill(t.externalTotal, { pedix: formatCurrency(order.externalTotal!), here: formatCurrency(order.total) }),
                shippingGap && fill(t.shippingGap, { amount: formatCurrency(gap) }),
              ].filter(Boolean).join(" ")}
            >
              {canEdit && open && (shippingGap ? (
                <Button variant="warning" disabled={saving} onClick={() => run(() => updateOrder(order.id, { shippingCost: gap }), t.shippingAdded)}>
                  <Plus />{t.addShipping}
                </Button>
              ) : (
                <Button variant="warning" nativeButton={false} render={<Link to={editLink(order.id)} />}><Pencil />{t.review}</Button>
              ))}
            </Notice>
          )}

          {missing.length > 0 && (
            <Notice
              title={fill(t.shortageTitle, { store })}
              text={[
                ...missing.slice(0, MISSING_SHOWN).map(m => `${fill(t.missing[m.missing === 1 ? 0 : 1], { count: m.missing })} ${m.name}`),
                // El resto se ve en la lista de artículos, cada uno con lo que le falta.
                ...(hidden > 0 ? [fill(t.moreMissing[hidden === 1 ? 0 : 1], { count: hidden })] : []),
              ].join(" · ")}
            >
              {can("documents", "edit") && <Button variant="warning" nativeButton={false} render={<Link to={`/documentos?nuevo=transfer&pedido=${order.id}`} />}><Truck />{t.askTransfer}</Button>}
              {!editable ? null : covering ? (
                <Button variant="outline" className="text-foreground" disabled={saving} onClick={() => run(() => updateOrder(order.id, { storeId: covering }), fill(t.moved, { store: storeName(covering) }))}>
                  <StoreIcon />{fill(t.moveTo, { store: storeName(covering) })}
                </Button>
              ) : otherStores.length > 0 && (
                <Button variant="outline" className="text-foreground" nativeButton={false} render={<Link to={editLink(order.id)} />}><StoreIcon />{t.changeStore}</Button>
              )}
            </Notice>
          )}
        </div>

        {transfers.length > 0 && (
          <PanelBlock title={t.transfers}>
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
          </PanelBlock>
        )}

        {/* Qué pidió: cada renglón con lo que importa para prepararlo, el envío como uno más y el total. */}
        <PanelBlock title={`${t.products} (${order.items.length})`}>
          <ul className="flex flex-col gap-2.5">
            {order.items.map((item, index) => {
              const product = products.find(p => p.sku === item.sku)
              const lack = missing.find(m => m.key === lineKey(item))?.missing ?? 0
              const left = open && !order.stockOut && product ? stockOf(product, order.storeId, item.variantId).available : null
              const low = !!product && stockProblem(product, [order.storeId]).low
              return (
                <li key={`${lineKey(item)} ${index}`} className="flex items-start gap-3">
                  <ProductPhoto id={product?.photos[0]} className="size-10 shrink-0 rounded-md" />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <b className="font-semibold tabular-nums">{item.quantity}</b> × {item.name}
                    <span className="block text-[0.8125rem] text-muted-foreground">
                      {[item.variant, item.details].filter(Boolean).join(" · ")}
                      {(item.variant || item.details) && left !== null && " · "}
                      {lack > 0 ? (
                        <span className="font-medium text-delete-ink"><PackageX className="mr-0.5 inline size-3.5 align-[-0.15em]" />{lack >= item.quantity ? t.noStock : fill(t.missing[lack === 1 ? 0 : 1], { count: lack })}</span>
                      ) : left !== null && (
                        <span className={cn(low && "font-medium text-warning-ink")}>{fill(t.left[left === 1 ? 0 : 1], { count: left })}</span>
                      )}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end tabular-nums">
                    <span className={cn(item.bonus && "text-muted-foreground line-through")}>{formatCurrency(item.price * item.quantity)}</span>
                    {item.bonus && <span className="text-xs font-medium text-accept-ink">{t.bonus}</span>}
                  </span>
                </li>
              )
            })}
            {(order.shippingCost > 0 || order.shippingFree) && (
              <li className="flex items-baseline justify-between gap-3">
                <span>{t.shipping}</span>
                <span className="shrink-0 tabular-nums">{order.shippingFree ? t.shippingFree : formatCurrency(order.shippingCost)}</span>
              </li>
            )}
            {order.adjustment !== 0 && (
              <li className="flex items-baseline justify-between gap-3">
                <span>{order.adjustment < 0 ? t.discounts : t.surcharges}</span>
                <span className="shrink-0 tabular-nums">{formatCurrency(order.adjustment)}</span>
              </li>
            )}
          </ul>
          <Separator />
          <p className="flex items-baseline justify-between gap-3 font-semibold">
            <span>{t.total}</span>
            <RollingNumber value={order.total} format="currency" />
          </p>
        </PanelBlock>

        {/* Adónde va. */}
        <PanelBlock title={t.delivery}>
          <p className="text-pretty">
            {order.deliveryMethod === "pickup" ? fill(t.pickupAt, { store }) : (
              <>
                {order.customerAddress ? (
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.customerAddress)}`} target="_blank" rel="noopener noreferrer" className="underline decoration-foreground/30 underline-offset-4">
                    {order.customerAddress}
                  </a>
                ) : labels.deliveryMethod.delivery}
                <span className="text-muted-foreground">, {fill(t.from, { store })}</span>
              </>
            )}
          </p>
          <DeliveryDay order={order} editable={canEdit && open} onSaved={onSaved} />
          {order.deliveryNote && (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-[0.8125rem] text-pretty">
              <span className="text-muted-foreground">{t.deliveryNote}: </span>{order.deliveryNote}
            </p>
          )}
        </PanelBlock>

        {/* Quién es. */}
        <PanelBlock title={t.customer}>
          <TruncatedText text={order.customerName} className="font-medium" />
          {(order.customerDni || order.customerEmail) && (
            <dl className="flex flex-col gap-1.5">
              {order.customerDni && <Row term={t.dni}><span className="tabular-nums">{Number(order.customerDni).toLocaleString("es-AR")}</span></Row>}
              {order.customerEmail && (
                <Row term={t.email}>
                  <TruncatedText text={order.customerEmail} render={<a href={`mailto:${order.customerEmail}`} />} className="w-fit underline decoration-foreground/30 underline-offset-4 max-md:py-1" />
                </Row>
              )}
            </dl>
          )}
          {order.customerPhone && (
            <span className="flex flex-wrap gap-2">
              <Button
                variant="outline" className="text-whatsapp hover:text-whatsapp"
                nativeButton={false}
                render={<a href={whatsappUrl(order.customerPhone, customerMessage(order, { seller, store, payUrl }))} target="_blank" rel="noopener noreferrer" />}
              >
                <WhatsAppIcon />{t.whatsappCustomer}
              </Button>
              <Button variant="outline" nativeButton={false} render={<a href={`tel:+${order.customerPhone}`} />}>
                <Phone />{formatPhone(order.customerPhone)}
              </Button>
            </span>
          )}
        </PanelBlock>

        {/* Cómo paga y en qué está el cobro. */}
        <PanelBlock title={t.pay.title}>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{paymentLabel(order)}</span>
            {(byLink || links.length > 0 || paid > 0) && <PayState state={paid > 0 && due === 0 ? "paid" : active ? "waiting" : "none"} test={!!active?.test} />}
          </p>
          {pedixStatus && due > 0 && (
            <p className="text-[0.8125rem] text-muted-foreground text-pretty">
              {fill(t.pay.inPedix, { status: labels.pedixPaymentStatus[pedixStatus as keyof typeof labels.pedixPaymentStatus] ?? pedixStatus })}
              {pedixCharges && order.status !== "cancelled" && ` ${t.pay.pedixLink}`}
            </p>
          )}
          {paid > 0 && due > 0 && <p className="text-[0.8125rem] text-muted-foreground">{fill(t.pay.partial, { paid: formatCurrency(paid), due: formatCurrency(due) })}</p>}
          {active && (
            <p className={cn("text-[0.8125rem]", outdated ? "text-warning-ink" : "text-muted-foreground")}>
              {fill(outdated ? t.pay.outdated : t.pay.current, { amount: formatCurrency(active.total) })}
            </p>
          )}
          {order.status !== "cancelled" && due > 0 && (
            <span className="flex flex-wrap gap-2">
              {active && !outdated ? (
                <>
                  <CopyButton variant={awaitingPay ? "primary" : "outline"} text={active.url} label={t.pay.copy} done={t.pay.copied} />
                  {order.customerPhone && (
                    <Button variant="outline" className="text-whatsapp hover:text-whatsapp" nativeButton={false} render={<a href={whatsappUrl(order.customerPhone, customerMessage(order, { seller, store, payUrl }))} target="_blank" rel="noopener noreferrer" />}>
                      <WhatsAppIcon />{t.pay.send}
                    </Button>
                  )}
                </>
              ) : canPay && (byLink || active) && (
                // Con un link activo no se ofrece otro: se reemplaza y el anterior se anula.
                <Button variant={awaitingPay && !pedixCharges ? "primary" : "outline"} onClick={() => setMode("cobro")}>
                  {active ? <RefreshCw /> : <Link2 />}
                  {active ? fill(t.pay.replace, { amount: formatCurrency(due) }) : t.pay.generate}
                </Button>
              )}
              {!byLink && !active && canPay && <Button variant="outline" onClick={() => setMode("cobro")}><Link2 />{t.pay.generate}</Button>}
            </span>
          )}
          {links.some(l => l !== active) && (
            <details className="group text-[0.8125rem]">
              <summary className="w-fit cursor-pointer list-none text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:underline max-md:py-2">
                {fill(t.pay.history, { count: links.filter(l => l !== active).length })}
              </summary>
              <LinkList links={links.filter(l => l !== active)} phoneOf={() => order.customerPhone} />
            </details>
          )}
        </PanelBlock>

        <PanelBlock title={copy.note.title}>
          <OrderNoteField order={order} onSaved={onSaved} />
        </PanelBlock>
      </div>

      <footer className={cn("flex flex-col gap-2.5 border-t px-4 py-3 sm:px-5", TOUCH)}>
        <FormError>{error}</FormError>
        {cancelling ? (
          <CancelConfirm
            text={[
              fill(order.stockOut ? copy.cancelOrder.return : copy.cancelOrder.release, { store }),
              transfers.some(d => d.status === "pending" || d.status === "in_transit") && copy.cancelOrder.transfer,
              links.some(isPayable) && paymentsCopy.order.cancelNote,
              copy.cancelOrder.final,
            ].filter(Boolean).join(" ")}
            title={fill(copy.cancelOrder.title, { number: order.number })}
            saving={saving}
            onKeep={() => setCancelling(false)}
            onCancel={() => run(() => setOrderStatus(order.id, "cancelled"), copy.cancelOrder.toast)}
          />
        ) : unpaidAsk && step ? (
          // Confirmar sin cobrar se pregunta, diciendo cuánto falta.
          <div role="alertdialog" aria-label={t.unpaid.title} aria-describedby="unpaid-text" className="flex flex-col gap-2.5">
            <p className="text-[0.8125rem] text-pretty">
              <b className="block text-sm font-semibold">{t.unpaid.title}</b>
              <span id="unpaid-text">{fill(t.unpaid.text, { amount: formatCurrency(due), store })}</span>
            </p>
            <div className="flex gap-2 sm:justify-end">
              <Button autoFocus variant="neutral" className="max-sm:flex-1" onClick={() => setUnpaidAsk(false)}>{t.unpaid.keep}</Button>
              <Button variant="primary" className="max-sm:flex-1" disabled={saving} onClick={() => run(() => setOrderStatus(order.id, step), t.done[step])}><Check />{t.unpaid.confirm}</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {canStep && step && (
              <p className="min-w-0 flex-[1_1_14rem] text-[0.8125rem] text-muted-foreground text-pretty">
                {fill(drops ? t.stock.drops : order.stockOut ? t.stock.out : t.stock.reserved, { store })}
              </p>
            )}
            <div className="flex flex-1 gap-2 sm:justify-end">
              <Button variant="outline" className="max-sm:flex-1" onClick={() => setMode("remito")}><FileText />{t.remito}</Button>
              {canStep && step && (awaitingPay ? (
                <Button variant="outline" className="max-sm:flex-1" disabled={saving} onClick={() => setUnpaidAsk(true)}>
                  <Check />{t.unpaid.label}
                </Button>
              ) : (
                <Button variant="primary" className="px-4 max-sm:flex-1" disabled={saving} onClick={() => run(() => setOrderStatus(order.id, step), t.done[step])}>
                  {step === "dispatched" ? <Truck /> : <Check />}{t.steps[step]}
                </Button>
              ))}
            </div>
          </div>
        )}
      </footer>
    </>
  )
}

/** Un aviso en amarillo con sus acciones. */
function Notice({ title, text, children }: { title?: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-lg bg-warning-soft p-3 text-warning-ink">
      <p className="flex gap-2.5 text-[0.8125rem]">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0 wrap-anywhere">
          {title && <b className="block font-medium">{title}</b>}
          {text}
        </span>
      </p>
      <div className="flex flex-wrap gap-2 empty:hidden">{children}</div>
    </div>
  )
}

const PAY_STATES = {
  paid: { variant: "success", icon: CircleCheck },
  waiting: { variant: "warning", icon: Hourglass },
  none: { variant: "neutral", icon: Link2 },
} as const

/** El estado del cobro. Cambia con una transición corta: es lo que se espera ver moverse. */
function PayState({ state, test }: { state: "paid" | "waiting" | "none"; test: boolean }) {
  const { variant, icon: Icon } = PAY_STATES[state]
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <m.span key={state} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="inline-flex items-center gap-1.5">
        <Badge variant={variant}><Icon />{t.pay[state]}</Badge>
        {test && <Badge variant="info"><FlaskConical />{t.pay.test}</Badge>}
      </m.span>
    </AnimatePresence>
  )
}

async function copyText(text: string, done: string, failed: string, description?: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(done, description ? { description } : undefined)
    return true
  } catch {
    toast.error(failed)
    return false
  }
}

/** Copia y lo dice en el mismo botón: el ícono pasa a un tilde por un momento. */
function CopyButton({ text, label, done, variant }: { text: string; label: string; done: string; variant: "primary" | "outline" }) {
  const [copied, setCopied] = useState(false)
  const copyNow = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(paymentsCopy.copyFailed)
    }
  }
  return (
    <Button variant={variant} onClick={() => void copyNow()} aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span key={copied ? "done" : "copy"} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ duration: 0.15 }} className="grid">
          {copied ? <Check /> : <Copy />}
        </m.span>
      </AnimatePresence>
      {copied ? done : label}
    </Button>
  )
}

/** El día de entrega, o acordarlo ahí mismo sin ir a editar el pedido. */
function DeliveryDay({ order, editable, onSaved }: { order: Order; editable: boolean; onSaved: (order: Order) => void }) {
  const [editing, setEditing] = useState(false)
  const [date, setDate] = useState(order.deliveryDate ?? "")
  const [slot, setSlot] = useState(order.deliverySlot ?? "")
  const { saving, error, save } = useSave()
  const when = [order.deliveryDate && formatDeliveryDate(order.deliveryDate), order.deliverySlot].filter(Boolean).join(", ")

  const submit = async () => {
    const saved = await save(() => updateOrder(order.id, { deliveryDate: date || null, deliverySlot: slot.trim() || null }))
    if (!saved) return
    toast.success(t.daySaved, { description: saved.number })
    setEditing(false)
    onSaved(saved)
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-2 rounded-lg bg-muted/60 p-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <Input type="date" aria-label={copy.form.date} className="h-9 max-md:h-11" value={date} onChange={e => setDate(e.target.value)} />
          <SlotField className="max-md:[&_[data-slot=input]]:h-11 max-md:[&_[data-slot=select-trigger]]:h-11" value={slot} onChange={setSlot} />
        </div>
        <FormError>{error}</FormError>
        <div className="flex gap-2 sm:justify-end">
          <Button variant="ghost" className="max-md:h-11" onClick={() => setEditing(false)}>{copy.note.cancel}</Button>
          <Button variant="primary" className="max-md:h-11" disabled={saving || !date} onClick={() => void submit()}>{t.saveDay}</Button>
        </div>
      </div>
    )
  }
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className={cn(!when && "text-muted-foreground")}>{when || t.noDate}</span>
      {editable && (
        <Button variant="outline" size="sm" className="max-md:h-11" onClick={() => setEditing(true)}>
          <CalendarDays />{when ? t.changeDay : t.agreeDay}
        </Button>
      )}
    </p>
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
