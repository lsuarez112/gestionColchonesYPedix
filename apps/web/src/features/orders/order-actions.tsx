import { useState } from "react"
import { Link } from "react-router"
import { Check, Ellipsis, FileText, MessageCircle, Pencil, Truck } from "lucide-react"
import type { Order, Seller } from "@/api/types"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { fill, whatsappUrl } from "@/lib/format"
import { setOrderStatus } from "@/lib/orders"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { nextStatus } from "./order-rules"

const t = copy.detail

/** Menú "…" de un pedido en la tabla: lo de todos los días sin abrir el detalle. Cancelar pide confirmación y queda ahí. */
export function OrderActions({ order, seller }: { order: Order; seller?: Seller }) {
  const [saving, setSaving] = useState(false)
  const step = nextStatus(order) as keyof typeof t.steps | null
  const to = (view: string) => `/pedidos?pedido=${encodeURIComponent(order.number)}&ver=${view}`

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
        {order.status !== "cancelled" && <DropdownMenuItem render={<Link to={to("editar")} />}><Pencil />{t.edit}</DropdownMenuItem>}
        <DropdownMenuItem render={<Link to={to("remito")} />}><FileText />{t.remito}</DropdownMenuItem>
        {order.customerPhone && (
          <DropdownMenuItem render={<a href={whatsappUrl(order.customerPhone, fill(t.customerMessage, { name: order.customerName.split(" ")[0], seller: seller?.name ?? "", order: order.number }))} target="_blank" rel="noopener noreferrer" />}>
            <MessageCircle />{t.whatsappCustomer}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
