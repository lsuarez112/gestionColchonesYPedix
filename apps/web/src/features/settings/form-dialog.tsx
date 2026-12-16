import { type FormEvent, type ReactNode, useState } from "react"
import { flushSync } from "react-dom"
import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DialogClose } from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PanelBody, PanelDialog, PanelFooter, PanelHeader } from "@/features/stock/panel-dialog"
import copy from "./copy.json"

interface FormTab {
  id: string
  title: string
  content: ReactNode
  /** Se monta recién al abrirla: hasta entonces sus campos no están en el FormData. */
  lazy?: boolean
}

interface FormDialogProps {
  title: string
  description?: string
  submitLabel?: string
  /** Guardar también borra o cancela algo: el botón lo dice y va en rojo. */
  destructive?: boolean
  wide?: boolean
  cancelLabel?: string
  /** Guarda. Si falla, el diálogo queda abierto con el motivo; si devuelve true, también queda abierto. */
  onSubmit: (data: FormData) => Promise<boolean | void>
  /** Terminó de cerrarse: el padre lo desmonta. */
  onClosed: () => void
  /** Faltan los datos: no se puede guardar (los esqueletos los pone quien lo usa). */
  loading?: boolean
  /** Suma el botón de borrar, que pide confirmación. Si falla, queda el motivo a la vista. */
  remove?: { label: string; question: string; text: string; onConfirm: () => Promise<void> }
  children?: ReactNode
  /** En lugar de `children`: pestañas de un mismo formulario, que se guardan juntas. */
  tabs?: FormTab[]
  defaultTab?: string
}

/** Diálogo con un formulario. Se abre al montarse, así siempre arranca con los datos actuales. */
export function FormDialog({ title, description, submitLabel = copy.save, destructive, wide, cancelLabel = copy.cancel, onSubmit, onClosed, loading = false, remove, children, tabs, defaultTab }: FormDialogProps) {
  const [open, setOpen] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState(false)

  const run = async (action: () => Promise<boolean | void>) => {
    setSaving(true)
    setError("")
    try {
      if (!(await action())) setOpen(false)
    } catch (e) {
      setError((e as Error).message)
      setRemoving(false)
    } finally {
      setSaving(false)
    }
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // Enter en un campo mientras se pregunta si borrar: no guarda.
    if (removing) return
    const data = new FormData(event.currentTarget)
    void run(() => onSubmit(data))
  }

  return (
    <PanelDialog onClose={() => { if (!saving) setOpen(false) }} onClosed={onClosed} wide={wide}>
      {open && (
        // data-no-swipe: los gestos de acá adentro no cambian de pestaña (React los propaga a SmoothTab).
        <form data-no-swipe onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <PanelHeader title={title} description={description} />
          {tabs ? (
            <FormTabs tabs={tabs} defaultTab={defaultTab} loading={loading} />
          ) : (
            <PanelBody>
              <FieldGroup className="gap-4">{children}</FieldGroup>
            </PanelBody>
          )}
          {remove && removing ? (
            <PanelFooter note={<span id="remove-text"><b className="block text-sm font-semibold text-foreground">{remove.question}</b>{remove.text}</span>}>
              <Button type="button" autoFocus variant="neutral" disabled={saving} aria-describedby="remove-text" onClick={() => setRemoving(false)}>{copy.keep}</Button>
              <Button type="button" variant="delete" disabled={saving} onClick={() => void run(remove.onConfirm)}><Trash2 />{saving ? copy.removing : remove.label}</Button>
            </PanelFooter>
          ) : (
            <PanelFooter error={error}>
              {remove && <Button type="button" variant="delete-soft" className="sm:mr-auto" disabled={saving} onClick={() => { setError(""); setRemoving(true) }}><Trash2 />{remove.label}</Button>}
              <DialogClose render={<Button type="button" variant="neutral" disabled={saving} />}>{cancelLabel}</DialogClose>
              <Button type="submit" variant={destructive ? "delete" : "primary"} disabled={saving || loading}>{saving ? copy.saving : submitLabel}</Button>
            </PanelFooter>
          )}
        </form>
      )}
    </PanelDialog>
  )
}

/** La lista de pestañas queda fija y cada panel hace su propio scroll. */
function FormTabs({ tabs, defaultTab = tabs[0].id, loading }: { tabs: FormTab[]; defaultTab?: string; loading: boolean }) {
  const [tab, setTab] = useState(defaultTab)
  const [visited, setVisited] = useState([defaultTab])
  const open = (id: string) => {
    setTab(id)
    setVisited(ids => (ids.includes(id) ? ids : [...ids, id]))
  }

  return (
    <Tabs value={tab} onValueChange={open} className="min-h-0 flex-1 gap-0">
      <div className="px-5 pt-3">
        <TabsList className="w-full group-data-horizontal/tabs:h-11 sm:group-data-horizontal/tabs:h-9">
          {tabs.map(({ id, title }) => <TabsTrigger key={id} value={id}>{title}</TabsTrigger>)}
        </TabsList>
      </div>
      {tabs.map(({ id, content, lazy }) => (
        <TabsContent
          key={id}
          value={id}
          keepMounted={!lazy || visited.includes(id)}
          aria-busy={loading}
          // Un campo inválido en una pestaña escondida trabaría Guardar sin explicación: se muestra antes
          // de que el navegador intente enfocarlo.
          onInvalidCapture={() => flushSync(() => open(id))}
          // Mismo alto en todas: al cambiar de pestaña el diálogo no salta.
          className="flex h-108 min-h-0 flex-initial flex-col"
        >
          <PanelBody>
            <FieldGroup className="gap-4">{content}</FieldGroup>
          </PanelBody>
        </TabsContent>
      ))}
    </Tabs>
  )
}

/** Interruptor de un formulario: toda la fila responde al toque. */
export function SwitchField({ label, hint, ...control }: {
  name?: string
  label: string
  hint: string
  defaultChecked?: boolean
  checked?: boolean
  disabled?: boolean
  onCheckedChange?: (checked: boolean) => void
}) {
  return (
    <label className="flex min-h-11 items-center gap-4">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-[0.8125rem] text-muted-foreground">{hint}</span>
      </span>
      <Switch {...control} />
    </label>
  )
}
