import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import copy from "./copy.json"
import { fill, type LocalSeller } from "./use-config"

const t = copy.keyDialog

/** Clave de lectura nueva: se prueba antes de guardarla (en la maqueta alcanza con 6 caracteres). */
export function KeyDialog({ seller, onClose, onSave }: { seller: LocalSeller | null; onClose: () => void; onSave: (seller: LocalSeller) => void }) {
  return (
    <Dialog open={!!seller} onOpenChange={o => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        {seller && <KeyForm key={seller.id} seller={seller} onSave={onSave} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function KeyForm({ seller, onSave, onClose }: { seller: LocalSeller; onSave: (seller: LocalSeller) => void; onClose: () => void }) {
  const [key, setKey] = useState("")
  const [error, setError] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (key.trim().length < 6) return setError(true)
    onSave(seller)
    onClose()
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{fill(t.title, { name: seller.name })}</DialogTitle>
        <DialogDescription>{t.description}</DialogDescription>
      </DialogHeader>
      <Field data-invalid={error}>
        <FieldLabel htmlFor="new-key">{t.label}</FieldLabel>
        <Input id="new-key" type="password" autoComplete="off" value={key} aria-invalid={error} placeholder={copy.addDialog.keyPlaceholder} onChange={e => { setKey(e.target.value); setError(false) }} />
        {error && <FieldError>{t.error}</FieldError>}
      </Field>
      <DialogFooter>
        <DialogClose render={<Button variant="neutral" type="button" />}>{t.cancel}</DialogClose>
        <Button variant="accept" type="submit">{t.submit}</Button>
      </DialogFooter>
    </form>
  )
}
