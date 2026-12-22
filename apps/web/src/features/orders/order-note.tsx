// Observación interna de un pedido: en la tabla, un botón que crece hasta el formulario; en el detalle, un campo.
import { type KeyboardEvent, useState } from "react"
import { ClipboardPenLine } from "lucide-react"
import type { Order } from "@/api/types"
import { MorphPopover, MorphPopoverClose } from "@/components/kokonutui/morph-popover"
import { Button, buttonVariants } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { FormError } from "@/features/stock/panel-dialog"
import { updateOrder } from "@/lib/orders"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { useSave } from "./order-utils"

const t = copy.note
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

const Shortcut = () => (
  <span className="flex items-center gap-1 text-xs text-muted-foreground max-md:invisible">
    <kbd className="rounded border bg-background px-1 font-sans text-[11px]">{isMac() ? "⌘" : "Ctrl"}</kbd>
    <kbd className="rounded border bg-background px-1 font-sans text-[11px]">↵</kbd>
    <span className="ml-1">{t.shortcut}</span>
  </span>
)

/** `onDone`: se guardó, o no había nada que cambiar. Si falla, queda lo escrito. */
function useNote(order: Order, { onSaved, onDone }: { onSaved?: (order: Order) => void; onDone?: () => void } = {}) {
  const note = order.notes ?? ""
  // Sin tocar (null) sigue a lo guardado, aunque lo cambie otra persona.
  const [draft, setDraft] = useState<string | null>(null)
  const { saving, error, save: attempt } = useSave()
  const value = draft ?? note
  const dirty = value.trim() !== note

  const save = async () => {
    if (saving) return
    const next = value.trim()
    if (dirty) {
      const saved = await attempt(() => updateOrder(order.id, { notes: next || null }))
      if (!saved) return
      onSaved?.(saved)
      toast.success(next ? t.saved : t.removed, {
        description: order.number,
        action: { label: t.undo, onClick: () => void updateOrder(order.id, { notes: note || null }).then(onSaved, (e: Error) => toast.error(e.message)) },
      })
    }
    setDraft(null)
    onDone?.()
  }
  const field = {
    value,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        void save()
      }
    },
    placeholder: t.placeholder,
    "aria-label": t.title,
    maxLength: 500,
  }
  return { note, dirty, saving, error, save, reset: () => setDraft(null), field }
}

/** En la tabla: leerla o cambiarla sin abrir el pedido. */
export function OrderNotePopover({ order }: { order: Order }) {
  const [open, setOpen] = useState(false)
  const { note, saving, error, save, reset, field } = useNote(order, { onDone: () => setOpen(false) })

  if (!can("orders", "edit")) return null
  return (
    // La fila entera abre el pedido: estos clics no.
    <span className="inline-flex" onClick={e => e.stopPropagation()}>
      <MorphPopover
        open={open}
        onOpenChange={next => {
          if (next) reset()
          setOpen(next)
        }}
        align="end"
        title={`${t.title} ${order.number}`}
        icon={<ClipboardPenLine />}
        triggerLabel={note ? `${t.edit} ${order.number}: ${note}` : `${t.add} ${order.number}`}
        triggerClassName={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), note ? "bg-muted text-foreground" : "text-muted-foreground/60")}
        trigger={<ClipboardPenLine />}
      >
        <div className="flex flex-col">
          <Textarea
            {...field}
            className="min-h-24 resize-none rounded-none border-0 bg-transparent px-3.5 shadow-none focus-visible:ring-0"
          />
          <FormError>{error}</FormError>
          <div className="flex items-center justify-between gap-3 border-t bg-muted/40 px-3 py-2">
            <Shortcut />
            <span className="flex gap-1.5">
              <MorphPopoverClose render={<Button variant="ghost" size="sm" />}>{t.cancel}</MorphPopoverClose>
              <Button variant="primary" size="sm" disabled={saving} onClick={save}>{t.save}</Button>
            </span>
          </div>
        </div>
      </MorphPopover>
    </span>
  )
}

/** En el detalle: un campo común; los botones aparecen al cambiar algo. */
export function OrderNoteField({ order, onSaved }: { order: Order; onSaved: (order: Order) => void }) {
  const { note, dirty, saving, error, save, reset, field } = useNote(order, { onSaved })

  // Solo lectura: la nota se ve, sin poder cambiarla.
  if (!can("orders", "edit")) {
    return <p className={cn("text-[0.8125rem]", note ? "wrap-anywhere whitespace-pre-wrap" : "text-muted-foreground")}>{note || t.none}</p>
  }
  return (
    <>
      <Textarea {...field} />
      <FormError>{error}</FormError>
      {dirty && (
        <div className="flex items-center justify-between gap-3">
          <Shortcut />
          <span className="flex gap-1.5">
            <Button variant="ghost" size="sm" disabled={saving} onClick={reset}>{t.cancel}</Button>
            <Button variant="primary" size="sm" disabled={saving} onClick={save}>{t.save}</Button>
          </span>
        </div>
      )}
    </>
  )
}
