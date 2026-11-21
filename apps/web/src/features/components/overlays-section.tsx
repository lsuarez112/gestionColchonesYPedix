import { useOrders } from "@/lib/order-edits"
import { useState } from "react"
import { toast } from "@/lib/toast"
import { getAccount, getSellers, useData } from "@/api"
import { OrderStatusBadge } from "@/components/domain/status-badges"
import { Section } from "@/components/domain/page-header"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { formatCurrency, whatsappUrl } from "@/lib/format"
import copy from "./copy.json"

export function OverlaysSection() {
  const o = copy.overlays
  const sellers = useData(getSellers)
  const orders = useOrders()
  const { settings } = useData(getAccount)
  const seller = sellers[1] ?? sellers[0]
  const order = orders.find(x => x.status === "pending") ?? orders[0]

  const initial = settings.alertTemplate
    .replaceAll("{contact}", seller.contactName)
    .replaceAll("{seller}", seller.name)
    .replaceAll("{differences}", o.dialogDifferences)
  const [message, setMessage] = useState(initial)

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message)
    } catch {
      /* sin portapapeles: el aviso igual confirma la intención */
    }
    toast(o.copied)
  }

  return (
    <Section title={o.title} description={o.description}>
      <Card className="flex-row flex-wrap items-center gap-3 p-5">
        <Dialog>
          <DialogTrigger render={<Button variant="warning" />}>{o.dialogOpen}</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{o.dialogTitle}</DialogTitle>
              <DialogDescription>{o.dialogDescription}</DialogDescription>
            </DialogHeader>
            <Textarea value={message} onChange={e => setMessage(e.target.value)} rows={6} aria-label={o.dialogTitle} />
            <DialogFooter>
              <DialogClose render={<Button variant="neutral" />}>{o.cancel}</DialogClose>
              <Button variant="outline" onClick={copyMessage}>{o.copy}</Button>
              <Button variant="accept" nativeButton={false} render={<a href={whatsappUrl(seller.phone, message)} target="_blank" rel="noreferrer" />}>
                {o.send}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Sheet>
          <SheetTrigger render={<Button variant="outline" />}>{o.sheetOpen}</SheetTrigger>
          <SheetContent side="right">
            <SheetHeader>
              <SheetTitle className="font-mono">{o.sheetTitle} {order.number}</SheetTitle>
              <SheetDescription>{o.sheetDescription}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4 text-sm">
              <OrderStatusBadge status={order.status} />
              <div>
                <span className="text-xs text-muted-foreground">{o.customer}</span>
                <p>{order.customerName}</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">{o.items}</span>
                <ul className="mt-1 flex flex-col gap-1.5">
                  {order.items.map(i => (
                    <li key={i.sku} className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0">
                        <span className="font-mono text-xs text-muted-foreground">{i.sku}</span> {i.name}
                      </span>
                      <span className="tabular-nums">{i.quantity} × {formatCurrency(i.price)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex items-baseline justify-between border-t border-border pt-3 font-medium">
                <span>{o.total}</span>
                <span className="tabular-nums">{formatCurrency(order.total)}</span>
              </div>
            </div>
          </SheetContent>
        </Sheet>

        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" />}>{o.tooltipOpen}</TooltipTrigger>
          <TooltipContent>{o.tooltipText}</TooltipContent>
        </Tooltip>

        <Button variant="secondary" onClick={() => toast(o.toastPlainText)}>{o.toastPlain}</Button>
        <Button
          variant="secondary"
          onClick={() => toast(o.toastUndoText, { action: { label: o.undo, onClick: () => toast(o.undone) } })}
        >
          {o.toastUndo}
        </Button>
      </Card>
    </Section>
  )
}
