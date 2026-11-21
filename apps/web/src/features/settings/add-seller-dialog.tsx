import { useState, type FormEvent } from "react"
import { CircleAlert, CircleCheck } from "lucide-react"
import { getCatalog, useData } from "@/api"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { fill, type LocalSeller } from "./use-config"

const t = copy.addDialog

const slug = (name: string) => name.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

/** Primer color de serie que ningún vendedor usa (si están todos usados, el primero). */
const freeSeries = (sellers: LocalSeller[]) => [1, 2, 3, 4, 5].find(n => !sellers.some(s => s.series === n)) ?? 1

/**
 * Alta de vendedor con la clave de lectura de Pedix. No se agrega sin probar antes la conexión.
 * En la maqueta la prueba da bien si hay dirección válida y una clave de 6 caracteres o más.
 */
export function AddSellerDialog({ open, sellers, onClose, onAdd }: { open: boolean; sellers: LocalSeller[]; onClose: () => void; onAdd: (seller: LocalSeller) => void }) {
  return (
    <Dialog open={open} onOpenChange={o => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        {/* El formulario se monta de nuevo en cada apertura: arranca vacío. */}
        {open && <AddSellerForm sellers={sellers} onAdd={onAdd} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function AddSellerForm({ sellers, onAdd, onClose }: { sellers: LocalSeller[]; onAdd: (seller: LocalSeller) => void; onClose: () => void }) {
  const catalog = useData(getCatalog)
  const [form, setForm] = useState({ name: "", zone: "", storeUrl: "", key: "", phone: "" })
  const [tested, setTested] = useState(false)
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm(f => ({ ...f, [field]: e.target.value }))
    setTested(false)
    setStatus(null)
  }

  const urlOk = (() => { try { return !!new URL(form.storeUrl) } catch { return false } })()
  const complete = !!form.name.trim() && !!form.zone.trim() && !!form.storeUrl.trim() && !!form.key.trim()

  const test = () => {
    const ok = urlOk && form.key.trim().length >= 6
    setTested(ok)
    setStatus(ok ? { ok, text: fill(t.testOk, { count: catalog.products.length }) } : { ok, text: t.testError })
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!complete) return setStatus({ ok: false, text: t.required })
    if (!tested) return setStatus({ ok: false, text: t.testFirst })
    const id = slug(form.name) || `vendedor-${sellers.length + 1}`
    if (sellers.some(s => s.id === id)) return setStatus({ ok: false, text: t.duplicate })
    onAdd({
      id, name: form.name.trim(), zone: form.zone.trim(), connection: "ok", minutesSinceRead: 0,
      contactName: "", phone: form.phone.replace(/\D/g, ""), series: freeSeries(sellers),
      storeUrl: form.storeUrl.trim(), adminUrl: "https://admin.pedix.app", logo: null,
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t.title}</DialogTitle>
        <DialogDescription>{t.description}</DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-3">
        <Field>
          <FieldLabel htmlFor="add-name">{t.name}</FieldLabel>
          <Input id="add-name" value={form.name} onChange={set("name")} autoComplete="off" placeholder={t.namePlaceholder} required />
        </Field>
        <Field>
          <FieldLabel htmlFor="add-zone">{t.zone}</FieldLabel>
          <Input id="add-zone" value={form.zone} onChange={set("zone")} autoComplete="off" placeholder={t.zonePlaceholder} required />
        </Field>
        <Field>
          <FieldLabel htmlFor="add-url">{t.storeUrl}</FieldLabel>
          <Input id="add-url" type="url" value={form.storeUrl} onChange={set("storeUrl")} placeholder={t.storeUrlPlaceholder} required />
        </Field>
        <Field>
          <FieldLabel htmlFor="add-key">{t.key}</FieldLabel>
          <Input id="add-key" type="password" value={form.key} onChange={set("key")} autoComplete="off" placeholder={t.keyPlaceholder} required />
        </Field>
        <Field>
          <FieldLabel htmlFor="add-phone">{t.phone}</FieldLabel>
          <Input id="add-phone" type="tel" inputMode="tel" value={form.phone} onChange={set("phone")} autoComplete="off" placeholder={t.phonePlaceholder} />
        </Field>
      </FieldGroup>
      <p role="status" className={cn("flex min-h-5 items-start gap-1.5 text-[0.8125rem]", status?.ok ? "text-accept-ink" : "text-delete-ink")}>
        {status && (status.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />)}
        {status?.text}
      </p>
      <DialogFooter>
        <DialogClose render={<Button variant="neutral" type="button" />}>{t.cancel}</DialogClose>
        <Button variant="outline" type="button" onClick={test}>{t.test}</Button>
        <Button variant="accept" type="submit">{t.submit}</Button>
      </DialogFooter>
    </form>
  )
}
