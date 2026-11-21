// Detalle de un pedido en un modal centrado (en el teléfono sube desde abajo). Dentro del mismo diálogo
// se pasa a editar el pedido o a emitir el remito, sin apilar modales.
import { useState, type ReactNode } from "react"
import { ArrowLeft, Ban, ExternalLink, FileText, MessageCircle, Pencil, Phone, TriangleAlert, User, X } from "lucide-react"
import type { Catalog, Order, Seller, Settings, User as AppUser } from "@/api/types"
import { UndoButton } from "@/components/kokonutui/undo-button"
import { SellerName } from "@/components/domain/seller-avatar"
import { OrderStatusBadge, WaitChip } from "@/components/domain/status-badges"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import labels from "@/data/labels.json"
import { formatCurrency, formatDuration, formatLastRead, formatPhone, formatShortDate, whatsappUrl } from "@/lib/format"
import { waitMinutes } from "@/lib/metrics"
import { setOrderStatus, useIsEdited, useRemito } from "@/lib/order-edits"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { OrderEditForm } from "./order-edit-form"
import { OrderNote } from "./order-note"
import { formatDeliveryDate, RemitoView } from "./remito"

const t = copy.detail
const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m)

/** Mensaje al vendedor a partir de la plantilla de Configuración. */
export function buildNotice(template: string, order: Order, seller: Seller) {
  const values: Record<string, string> = {
    contact: seller.contactName,
    seller: seller.name,
    order: order.number,
    customer: order.customerName,
    total: formatCurrency(order.total),
    wait: formatDuration(waitMinutes(order)),
  }
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)
}

/** Enlace al pedido en el admin de Pedix del vendedor.
 *  PENDIENTE: confirmar con Pedix la ruta real del detalle de un pedido; hoy se asume `/pedidos/<número>`. */
export const pedixOrderUrl = (seller: Seller, order: Order) => `${seller.adminUrl}/pedidos/${order.number.replace("#", "")}`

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
    <div className="grid grid-cols-[6.5rem_1fr] items-baseline gap-3">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

type Mode = "view" | "edit" | "remito"

export function OrderDialog({ order, seller, settings, users, catalog, currentUserId, claimedBy, onToggleClaim, onClose }: {
  order: Order | null
  seller: Seller | undefined
  settings: Settings
  users: AppUser[]
  catalog: Catalog
  currentUserId: string
  claimedBy: string | null
  onToggleClaim: () => void
  onClose: () => void
}) {
  // Se conserva el último pedido abierto para que el contenido no desaparezca durante la animación de cierre.
  const [last, setLast] = useState<{ order: Order; seller: Seller | undefined } | null>(null)
  const [mode, setMode] = useState<Mode>("view")
  if (order && last?.order !== order) {
    if (last?.order.number !== order.number) setMode("view")
    setLast({ order, seller })
  }
  const shown = order ? { order, seller } : last

  return (
    <Dialog open={!!order} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "flex max-h-[min(90dvh,48rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl",
          // Teléfono: hoja que sube desde abajo, a todo el ancho.
          "max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none",
        )}
      >
        {shown && (
          <Body
            {...shown}
            mode={mode}
            setMode={setMode}
            settings={settings}
            users={users}
            catalog={catalog}
            currentUserId={currentUserId}
            claimedBy={claimedBy}
            onToggleClaim={onToggleClaim}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function Body({ order, seller, mode, setMode, settings, users, catalog, currentUserId, claimedBy, onToggleClaim }: {
  order: Order
  seller: Seller | undefined
  mode: Mode
  setMode: (mode: Mode) => void
  settings: Settings
  users: AppUser[]
  catalog: Catalog
  currentUserId: string
  claimedBy: string | null
  onToggleClaim: () => void
}) {
  const pending = order.status === "pending"
  const claimer = users.find(u => u.id === claimedBy)
  const mine = claimedBy === currentUserId
  const edited = useIsEdited(order.number)
  const remito = useRemito(order.number)
  const title = mode === "edit" ? copy.edit.title : mode === "remito" ? copy.remito.title : t.title

  const header = (
    <header className="relative flex flex-col gap-1 border-b px-5 pt-4 pb-3 pr-14">
      <div className="flex items-center gap-2">
        {mode !== "view" && (
          <Button variant="ghost" size="icon-sm" className="-ml-2" aria-label={copy.edit.back} onClick={() => setMode("view")}>
            <ArrowLeft />
          </Button>
        )}
        <DialogTitle className="text-lg font-semibold">
          {title} <span className="font-mono text-base font-medium">{order.number}</span>
        </DialogTitle>
      </div>
      <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem]">
        {mode === "edit" ? copy.edit.description : mode === "remito" ? copy.remito.description : (
          <>
            <span>{formatShortDate(order.createdAt)}</span>
            {seller && <><span aria-hidden="true">·</span><SellerName seller={seller} className="text-foreground" /></>}
          </>
        )}
      </DialogDescription>
      <DialogClose render={<Button variant="ghost" size="icon-sm" className="absolute top-3 right-3" aria-label={t.close} />}>
        <X />
      </DialogClose>
    </header>
  )

  if (mode === "edit") return <>{header}<OrderEditForm order={order} catalog={catalog} onDone={() => setMode("view")} /></>
  if (mode === "remito" && seller) return <>{header}<RemitoView order={order} seller={seller} onBack={() => setMode("view")} /></>

  const customerMessage = seller ? fill(t.customerMessage, { name: order.customerName.split(" ")[0], seller: seller.name, order: order.number }) : ""
  const canCancel = order.status === "pending" || order.status === "confirmed"

  return (
    <>
      {header}
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <OrderStatusBadge status={order.status} />
          {pending && <WaitChip order={order} settings={settings} />}
          {claimedBy && <Badge variant="neutral"><User />{mine ? t.claimedByYou : `${t.claimedBy} ${claimer?.name ?? ""}`}</Badge>}
          {edited && <Badge variant="info"><Pencil />{t.edited}</Badge>}
          {remito && <Badge variant="neutral"><FileText />{fill(t.remitoIssued, { number: remito.number, date: formatShortDate(remito.issuedAt) })}</Badge>}
        </div>

        {seller && seller.connection !== "ok" && (
          <div role="alert" className="flex gap-2.5 rounded-lg bg-warning-soft p-3 text-warning-ink">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <p className="text-[0.8125rem]">
              <b className="block font-medium">{t.offlineTitle} {formatLastRead(seller.minutesSinceRead)}</b>
              {t.offlineBody}
            </p>
          </div>
        )}

        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          <div className="flex flex-col gap-5">
            <Block title={t.customer}>
              <dl className="flex flex-col gap-1.5">
                <Row term={t.name}>{order.customerName}</Row>
                <Row term={t.phone}>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <a href={`tel:+${order.customerPhone}`} className="inline-flex items-center gap-1.5 underline-offset-4 hover:underline">
                      <Phone className="size-3.5" />{formatPhone(order.customerPhone)}
                    </a>
                    <a href={whatsappUrl(order.customerPhone, customerMessage)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-accept-ink underline-offset-4 hover:underline">
                      <MessageCircle className="size-3.5" />{t.whatsappCustomer}
                    </a>
                  </span>
                </Row>
              </dl>
            </Block>
            <Block title={t.delivery}>
              <dl className="flex flex-col gap-1.5">
                <Row term={t.delivery}>{labels.deliveryMethod[order.deliveryMethod]}</Row>
                {order.customerAddress && <Row term={t.address}>{order.customerAddress}</Row>}
                <Row term={t.date}>{order.deliveryDate ? formatDeliveryDate(order.deliveryDate) : <span className="text-muted-foreground">{t.noDate}</span>}</Row>
                {order.deliverySlot && <Row term={t.slot}>{order.deliverySlot}</Row>}
                <Row term={t.payment}>{labels.paymentMethod[order.paymentMethod]}</Row>
              </dl>
            </Block>
            <Block title={copy.note.title}>
              <OrderNote order={order} variant="block" />
            </Block>
          </div>

          <Block title={t.products}>
            <ul className="flex flex-col gap-2">
              {order.items.map(item => (
                <li key={item.sku} className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    {item.quantity} × {item.name}
                    <span className="block font-mono text-xs text-muted-foreground">{item.sku} · {formatCurrency(item.price)} c/u</span>
                  </span>
                  <span className="shrink-0 tabular-nums">{formatCurrency(item.price * item.quantity)}</span>
                </li>
              ))}
            </ul>
            <Separator />
            <p className="flex items-baseline justify-between gap-3 font-medium">
              <span>{t.total}</span>
              <span className="tabular-nums">{formatCurrency(order.total)}</span>
            </p>
          </Block>
        </div>

        <p className="text-[0.8125rem] text-muted-foreground">{t.readOnly}</p>
      </div>

      {/* Acciones: editar y remito a la izquierda; lo que sale de la app (WhatsApp, Pedix) a la derecha. */}
      <footer className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
        <Button variant="edit-soft" onClick={() => setMode("edit")}><Pencil />{t.edit}</Button>
        {seller && <Button variant="outline" onClick={() => setMode("remito")}><FileText />{t.remito}</Button>}
        {pending && <Button variant="ghost" onClick={onToggleClaim}><User />{mine ? t.release : t.claim}</Button>}
        {canCancel && (
          <UndoButton
            key={order.number}
            tone="delete"
            icon={Ban}
            label={copy.cancelOrder.label}
            doneLabel={copy.cancelOrder.done}
            resetAfter={null}
            onCommit={() => {
              setOrderStatus(order.number, "cancelled")
              toast(copy.cancelOrder.toast, { description: copy.cancelOrder.toastDescription.replace("{number}", order.number) })
            }}
          />
        )}
        <span className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          {seller && (
            <Button
              variant="accept-soft"
              className="flex-1 sm:flex-none"
              nativeButton={false}
              render={<a href={whatsappUrl(seller.phone, buildNotice(settings.orderTemplate, order, seller))} target="_blank" rel="noopener noreferrer" />}
            >
              <MessageCircle />{t.notify}
            </Button>
          )}
          {seller && (
            <Button variant="primary" className="flex-1 sm:flex-none" nativeButton={false} render={<a href={pedixOrderUrl(seller, order)} target="_blank" rel="noopener noreferrer" />}>
              {t.openInPedix}<ExternalLink />
            </Button>
          )}
        </span>
      </footer>
    </>
  )
}
