import { useState } from "react"
import { Link } from "react-router"
import { Check, Ellipsis, FileText, MessageCircle, Pencil, Truck } from "lucide-react"
import type { Order, Seller } from "@/api/types"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { fill, whatsappUrl } from "@/lib/format"
import { setOrderStatus } from "@/lib/orders"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { nextStatus } from "./order-rules"
import { editLink, orderLink } from "./order-utils"

const t = copy.detail

/** Menú "…" de un pedido en la tabla: lo de todos los días sin abrir el detalle. Cancelar pide confirmación y queda ahí. */
export function OrderActions({ order, seller }: { order: Order; seller?: Seller }) {
  const [saving, setSaving] = useState(false)
  const editable = can("orders", "edit")
  const step = editable ? (nextStatus(order) as keyof typeof t.steps | null) : null

  const advance = async () => {
    setSaving(true)
    try {
      const saved = await setOrderStatus(order.id, step!)
      toast.success(t.done[step!], { description: saved.number })
    } catch (e) {
      toast.error((e as Error).message)
    }
    setSaving(false)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" disabled={saving} aria-label={fill(copy.actions, { number: order.number })} onClick={e => e.stopPropagation()} />}>
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {step && (
          <>
            <DropdownMenuItem onClick={advance}>{step === "dispatched" ? <Truck /> : <Check />}{t.steps[step]}</DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {editable && order.status !== "cancelled" && <DropdownMenuItem render={<Link to={editLink(order.id)} />}><Pencil />{t.edit}</DropdownMenuItem>}
        <DropdownMenuItem render={<Link to={`${orderLink(order.number)}&ver=remito`} />}><FileText />{t.remito}</DropdownMenuItem>
        {order.customerPhone && (
          <DropdownMenuItem render={<a href={whatsappUrl(order.customerPhone, fill(t.customerMessage, { name: order.customerName.split(" ")[0], seller: seller?.name ?? "", order: order.number }))} target="_blank" rel="noopener noreferrer" />}>
            <MessageCircle />{t.whatsappCustomer}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
