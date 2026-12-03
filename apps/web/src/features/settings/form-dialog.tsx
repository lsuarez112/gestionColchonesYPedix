import { type FormEvent, type ReactNode, useState } from "react"
import { Button } from "@/components/ui/button"
import { DialogClose } from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { PanelBody, PanelDialog, PanelFooter, PanelHeader } from "@/features/stock/panel-dialog"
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
    <PanelDialog onClose={() => { if (!saving) setOpen(false) }} onClosed={onClosed}>
      {open && (
        // data-no-swipe: los gestos de acá adentro no cambian de pestaña (React los propaga a SmoothTab).
        <form data-no-swipe onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <PanelHeader title={title} description={description} />
          <PanelBody>
            <FieldGroup className="gap-4">{children}</FieldGroup>
          </PanelBody>
          <PanelFooter error={error}>
            <DialogClose render={<Button type="button" variant="neutral" disabled={saving} />}>{cancelLabel}</DialogClose>
            <Button type="submit" variant="primary" disabled={saving}>{saving ? copy.saving : submitLabel}</Button>
          </PanelFooter>
        </form>
      )}
    </PanelDialog>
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
