import { type FormEvent, type ReactNode, useState } from "react"
import { CircleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import copy from "./copy.json"

interface FormDialogProps {
  title: string
  description?: string
  submitLabel?: string
  cancelLabel?: string
  /** Guarda. Si falla, el diálogo queda abierto con el motivo; si devuelve true, también queda abierto. */
  onSubmit: (data: FormData) => Promise<boolean | void>
  /** Terminó de cerrarse: el padre lo desmonta. */
  onClosed: () => void
  children: ReactNode
}

/** Diálogo con un formulario. Se abre al montarse, así siempre arranca con los datos actuales. */
export function FormDialog({ title, description, submitLabel = copy.save, cancelLabel = copy.cancel, onSubmit, onClosed, children }: FormDialogProps) {
  const [open, setOpen] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setSaving(true)
    setError("")
    try {
      if (!(await onSubmit(data))) setOpen(false)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={next => { if (!saving) setOpen(next) }} onOpenChangeComplete={next => { if (!next) onClosed() }}>
      {/* data-no-swipe: los gestos de acá adentro no cambian de pestaña (React los propaga a SmoothTab). */}
      <DialogContent data-no-swipe className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
          <DialogHeader className="pr-8">
            <DialogTitle className="leading-snug">{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <FieldGroup className="gap-4">{children}</FieldGroup>
          {/* En una fila también en el teléfono: con el teclado abierto queda más lugar para los campos. */}
          <DialogFooter className="flex-row flex-wrap bg-popover">
            {error && (
              <p role="alert" className="flex basis-full gap-2 rounded-lg bg-delete-soft p-3 text-delete-ink">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                {error}
              </p>
            )}
            <DialogClose render={<Button type="button" variant="neutral" className="h-11 flex-1" disabled={saving} />}>{cancelLabel}</DialogClose>
            <Button type="submit" variant="accept" className="h-11 flex-1" disabled={saving}>{saving ? copy.saving : submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Interruptor de un formulario: toda la fila responde al toque. */
export function SwitchField({ name, label, hint, defaultChecked }: { name: string; label: string; hint: string; defaultChecked: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-4">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-[0.8125rem] text-muted-foreground">{hint}</span>
      </span>
      <Switch name={name} defaultChecked={defaultChecked} />
    </label>
  )
}
