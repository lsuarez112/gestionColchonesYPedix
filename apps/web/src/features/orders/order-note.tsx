import { type KeyboardEvent, useState } from "react"
import { Plus, StickyNote } from "lucide-react"
import type { Order } from "@/api/types"
import { MorphPopover, MorphPopoverClose } from "@/components/kokonutui/morph-popover"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { FormError } from "@/features/stock/panel-dialog"
import { updateOrder } from "@/lib/orders"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { useSave } from "./order-utils"
import { can } from "@/lib/permissions"

const t = copy.note
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

/**
 * Observación interna de un pedido, editable al toque: el botón, del ancho del detalle, crece hasta el
 * formulario (morph popover).
 */
export function OrderNote({ order, onSaved }: { order: Order; onSaved: (order: Order) => void }) {
  const note = order.notes ?? ""
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(note)
  const { saving, error, save: attempt } = useSave()

  const write = async (text: string) => {
    const saved = await attempt(() => updateOrder(order.id, { notes: text || null }))
    if (saved) onSaved(saved)
    return saved
  }
  const save = async () => {
    const next = draft.trim()
    // Si falla, queda abierto con lo escrito.
    if (next !== note && !(await write(next))) return
    setOpen(false)
    if (next === note) return
    toast.success(next ? t.saved : t.removed, {
      description: order.number,
      action: { label: t.undo, onClick: () => void updateOrder(order.id, { notes: note || null }).then(onSaved, (e: Error) => toast.error(e.message)) },
    })
  }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void save()
    }
  }

  // Solo lectura: la nota se ve, sin poder cambiarla.
  if (!can("orders", "edit")) {
    return <p className={cn("text-[0.8125rem]", note ? "wrap-anywhere whitespace-pre-wrap" : "text-muted-foreground")}>{note || t.none}</p>
  }
  return (
    <span className="flex w-full">
      <MorphPopover
        open={open}
        onOpenChange={next => {
          if (next) setDraft(note)
          setOpen(next)
        }}
        width="max(20rem, var(--anchor-width))"
        title={`${t.title} ${order.number}`}
        icon={<StickyNote />}
        triggerLabel={note ? `${t.edit}: ${note}` : `${t.add} ${order.number}`}
        triggerClassName={cn(
          "inline-flex min-h-11 w-full min-w-0 items-start gap-1.5 rounded-lg border px-3 py-2.5 text-left text-[0.8125rem] outline-none transition-colors hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:mt-0.5 [&_svg]:size-3.5 [&_svg]:shrink-0",
          note ? "bg-muted/40 text-foreground" : "border-dashed text-muted-foreground",
        )}
        trigger={
          <>
            {note ? <StickyNote className="text-muted-foreground" /> : <Plus />}
            <span className="min-w-0 wrap-anywhere whitespace-pre-wrap">{note || t.addLong}</span>
          </>
        }
      >
        <div className="flex flex-col">
          <label htmlFor={`note-${order.number}`} className="sr-only">{t.placeholder}</label>
          <Textarea
            id={`note-${order.number}`}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t.placeholder}
            maxLength={500}
            className="min-h-24 resize-none rounded-none border-0 bg-transparent px-3.5 shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <FormError>{error}</FormError>
          <div className="flex items-center justify-between gap-3 border-t bg-muted/40 px-3 py-2">
            <span className="flex items-center gap-1 text-xs text-muted-foreground max-md:invisible">
              <kbd className="rounded border bg-background px-1 font-sans text-[11px]">{isMac() ? "⌘" : "Ctrl"}</kbd>
              <kbd className="rounded border bg-background px-1 font-sans text-[11px]">↵</kbd>
              <span className="ml-1">{t.shortcut}</span>
            </span>
            <span className="flex gap-1.5">
              <MorphPopoverClose render={<Button variant="ghost" size="sm" className="max-md:h-11" />}>{t.cancel}</MorphPopoverClose>
              <Button variant="primary" size="sm" className="max-md:h-11" disabled={saving} onClick={save}>{t.save}</Button>
            </span>
          </div>
        </div>
      </MorphPopover>
    </span>
  )
}
