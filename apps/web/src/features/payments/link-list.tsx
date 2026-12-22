// Lista de links de pago con sus acciones. La usan la pantalla y el detalle del pedido.
import { useState } from "react"
import { Link } from "react-router"
import { Ban, CircleCheck, Clock, Copy, Ellipsis, FlaskConical, Hourglass, RefreshCw, Undo2 } from "lucide-react"
import { mutate, type PaymentLink, type PaymentLinkStatus } from "@/api"
import { WhatsAppIcon } from "@/components/domain/whatsapp-icon"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { orderLink, useSave } from "@/features/orders/order-utils"
import { FormError } from "@/features/stock/panel-dialog"
import { fill, formatShortDate, whatsappUrl } from "@/lib/format"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { formatExact, linkDetail, shareText } from "./payments"

const STATUS = {
  active: { variant: "warning", icon: Hourglass },
  paid: { variant: "success", icon: CircleCheck },
  refunded: { variant: "error", icon: Undo2 },
  cancelled: { variant: "neutral", icon: Ban },
  expired: { variant: "neutral", icon: Clock },
} as const satisfies Record<PaymentLinkStatus, unknown>

function LinkStatusBadge({ status }: { status: PaymentLinkStatus }) {
  const { variant, icon: Icon } = STATUS[status]
  return <Badge variant={variant}><Icon />{copy.status[status]}</Badge>
}

async function copyLink(link: PaymentLink) {
  try {
    await navigator.clipboard.writeText(link.url)
    toast.success(copy.copied)
  } catch {
    toast.error(copy.copyFailed)
  }
}

/** Sin teléfono, WhatsApp pregunta a quién mandarlo. */
const shareUrl = (link: PaymentLink, phone = "") => whatsappUrl(phone, shareText(link))

export function ShareButtons({ link, phone }: { link: PaymentLink; phone?: string }) {
  return (
    <>
      <Button variant="outline" onClick={() => void copyLink(link)}><Copy />{copy.copy}</Button>
      <Button variant="outline" className="text-whatsapp hover:text-whatsapp" nativeButton={false} render={<a href={shareUrl(link, phone)} target="_blank" rel="noopener noreferrer" />}>
        <WhatsAppIcon />{copy.whatsapp}
      </Button>
    </>
  )
}

/** `showOrder`: con el enlace al pedido, cuando la lista está fuera de su detalle. */
export function LinkList({ links, phoneOf, showOrder }: { links: PaymentLink[]; phoneOf: (link: PaymentLink) => string | undefined; showOrder?: boolean }) {
  return <ul className="divide-y">{links.map(link => <LinkRow key={link.id} link={link} phone={phoneOf(link)} showOrder={showOrder} />)}</ul>
}

function LinkRow({ link, phone, showOrder }: { link: PaymentLink; phone?: string; showOrder?: boolean }) {
  const [asking, setAsking] = useState(false)
  const { saving, error, save } = useSave()
  const active = link.status === "active"
  // El concepto que se propone ("Pedido #0045") no dice nada más que el pedido: en su detalle sobra.
  const plainTitle = !!link.orderNumber && link.title === fill(copy.form.orderConcept, { number: link.orderNumber })
  const editable = can("payments", "edit")
  // Uno vencido o cancelado pudo pagarse justo antes: también se verifica.
  const checkable = editable && link.status !== "paid" && link.status !== "refunded"

  const check = async () => {
    const now = await save(() => mutate<PaymentLink>("POST", `/payments/links/${link.id}/check`))
    if (now) toast[now.status === "paid" ? "success" : "info"](now.status === "paid" ? copy.checkedPaid : copy.checkedOther)
  }
  const cancel = async () => {
    const now = await save(() => mutate<PaymentLink>("POST", `/payments/links/${link.id}/cancel`))
    if (!now) return
    setAsking(false)
    if (now.status === "paid") toast.success(copy.checkedPaid)
    else toast.success(copy.cancelled)
  }

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <b className="font-semibold tabular-nums">{formatExact(link.total)}</b>
            <LinkStatusBadge status={link.status} />
            {link.test && <Badge variant="info"><FlaskConical />{copy.test}</Badge>}
          </p>
          {plainTitle
            ? showOrder && <p className="text-sm"><Link to={orderLink(link.orderNumber!)} className="underline underline-offset-4 max-md:py-2">{link.title}</Link></p>
            : <p className="text-sm wrap-anywhere">{link.title}</p>}
          <p className="text-[0.8125rem] text-muted-foreground">{linkDetail(link)}</p>
          <p className="text-xs text-muted-foreground">
            {formatShortDate(link.createdAt)}
            {showOrder && link.orderNumber && !plainTitle && <> · <Link to={orderLink(link.orderNumber)} className="font-mono underline underline-offset-4 max-md:py-2">{link.orderNumber}</Link></>}
          </p>
        </div>
        {(active || checkable) && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="-mr-1.5 max-md:size-11" disabled={saving} aria-label={fill(copy.actions, link)} />}><Ellipsis /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 max-md:[&_[role=menuitem]]:min-h-11" finalFocus={!asking}>
              {active && (
                <>
                  <DropdownMenuItem onClick={() => void copyLink(link)}><Copy />{copy.copy}</DropdownMenuItem>
                  <DropdownMenuItem render={<a href={shareUrl(link, phone)} target="_blank" rel="noopener noreferrer" />}><WhatsAppIcon />{copy.whatsapp}</DropdownMenuItem>
                </>
              )}
              {checkable && <DropdownMenuItem onClick={() => void check()}><RefreshCw />{copy.check}</DropdownMenuItem>}
              {active && editable && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setAsking(true)}><Ban />{copy.cancel}</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {asking && active && (
        <div role="alertdialog" aria-label={copy.cancelQuestion} aria-describedby={`cancel-link-${link.id}`} className="flex flex-col gap-2.5 rounded-lg bg-muted/60 p-3 text-[0.8125rem]">
          <p><b className="block text-sm font-semibold">{copy.cancelQuestion}</b><span id={`cancel-link-${link.id}`}>{copy.cancelText}</span></p>
          <div className="flex gap-2 max-md:*:h-11">
            <Button autoFocus variant="neutral" disabled={saving} onClick={() => setAsking(false)}>{copy.keep}</Button>
            <Button variant="delete" disabled={saving} onClick={() => void cancel()}><Ban />{copy.cancel}</Button>
          </div>
        </div>
      )}
      <FormError>{error}</FormError>
    </li>
  )
}
