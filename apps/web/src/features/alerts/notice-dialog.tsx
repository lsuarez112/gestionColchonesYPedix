import { useState } from "react"
import { Copy } from "lucide-react"
import { WhatsAppIcon } from "@/components/domain/whatsapp-icon"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { fill, formatPhone, whatsappUrl } from "@/lib/format"
import { toast } from "@/lib/toast"
import { type NoticeItem } from "./alert-utils"
import copy from "./copy.json"

const t = copy.notice

/**
 * Aviso al vendedor: el mensaje sale de la plantilla de Configuración y se puede editar antes de enviarlo.
 * La cola permite avisar a varios vendedores seguidos (un mensaje a cada uno).
 */
export function NoticeDialog({ queue, total, onSent, onClose }: {
  queue: NoticeItem[]
  /** Cuántos mensajes tenía la cola al abrirse, para "mensaje 2 de 3". */
  total: number
  onSent: (item: NoticeItem) => void
  onClose: () => void
}) {
  // Se conserva el último aviso para que el contenido no desaparezca durante la animación de cierre.
  const [last, setLast] = useState<NoticeItem | null>(null)
  const head = queue[0]
  if (head && last !== head) setLast(head)
  const shown = head ?? last

  return (
    <Dialog open={!!head} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-lg">
        {shown && <NoticeBody key={`${shown.seller.id}-${queue.length}`} item={shown} index={total - queue.length + 1} total={total} onSent={onSent} />}
      </DialogContent>
    </Dialog>
  )
}

function NoticeBody({ item, index, total, onSent }: { item: NoticeItem; index: number; total: number; onSent: (item: NoticeItem) => void }) {
  const [text, setText] = useState(item.text)
  const { seller } = item

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(t.copiedToast)
      onSent(item)
    } catch {
      toast.error(t.copyFailed)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {t.title}
          {total > 1 && <span className="ml-2 text-xs font-normal text-muted-foreground">{fill(t.counter, { i: index, n: total })}</span>}
        </DialogTitle>
        <DialogDescription>
          {fill(t.to, { contact: seller.contactName, seller: seller.name, phone: formatPhone(seller.phone) })}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="notice-text">{t.messageLabel}</Label>
        <Textarea id="notice-text" value={text} onChange={e => setText(e.target.value)} rows={9} className="max-h-[50dvh] resize-none text-[0.8125rem] md:text-[0.8125rem]" />
      </div>
      <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <DialogClose render={<Button variant="neutral" />}>{t.cancel}</DialogClose>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={copyText}>
            <Copy />
            {t.copy}
          </Button>
          <Button
            variant="accept"
            nativeButton={false}
            render={<a href={whatsappUrl(seller.phone, text)} target="_blank" rel="noopener noreferrer" />}
            onClick={() => {
              toast.success(t.sentToast)
              onSent(item)
            }}
          >
            <WhatsAppIcon />
            {t.whatsapp}
          </Button>
        </div>
      </DialogFooter>
    </>
  )
}
