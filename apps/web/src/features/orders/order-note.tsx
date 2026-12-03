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

const t = copy.note
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

/**
 * Observación interna de un pedido, editable al toque: el botón crece hasta el formulario (morph popover).
 * `cell` para la tabla (chip chico); `block` para el detalle (ocupa el ancho).
 */
export function OrderNote({ order, variant = "cell", onSaved }: { order: Order; variant?: "cell" | "block"; onSaved?: (order: Order) => void }) {
  const note = order.notes ?? ""
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(note)
  const { saving, error, save: attempt } = useSave()

  const write = async (text: string) => {
    const saved = await attempt(() => updateOrder(order.id, { notes: text || null }))
    if (saved) onSaved?.(saved)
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

  const block = variant === "block"
  return (
    // En la tabla, la fila abre el detalle al tocarla: los clicks del popover (que llegan por el árbol de React) no suben.
    <span className={cn("inline-flex", block && "flex w-full")} onClick={e => e.stopPropagation()}>
      <MorphPopover
        open={open}
        onOpenChange={next => {
          if (next) setDraft(note)
          setOpen(next)
        }}
        width={block ? 360 : 320}
        title={`${t.title} ${order.number}`}
        icon={<StickyNote />}
        triggerLabel={note ? `${t.edit}: ${note}` : `${t.add} ${order.number}`}
        triggerClassName={cn(
          "inline-flex min-w-0 items-center gap-1.5 text-left outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-3.5 [&_svg]:shrink-0",
          block
            ? "min-h-11 w-full items-start rounded-lg border border-dashed px-3 py-2.5 text-[0.8125rem] hover:bg-muted/60"
            : "h-7 max-w-48 rounded-full px-2.5 text-xs ring-1 ring-foreground/10 ring-inset hover:bg-muted",
          note ? "text-foreground" : "text-muted-foreground",
          block && note && "border-solid bg-muted/40",
        )}
        trigger={
          <>
            {note ? <StickyNote className={cn("text-muted-foreground", block && "mt-0.5")} /> : <Plus className={cn(block && "mt-0.5")} />}
            <span className={cn(block ? "whitespace-pre-wrap" : "truncate")}>{note || (block ? t.addLong : t.add)}</span>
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
