// Alta, cambio de nombre y borrado de las categorías de los artículos.
import { useState } from "react"
import { Pencil, Plus, Trash2, X } from "lucide-react"
import { getCategories, getProducts, mutate, useData, type Category } from "@/api"
import { Choice, FormField } from "@/components/domain/form-fields"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FormError, PanelBody, PanelHeader } from "@/features/stock/panel-dialog"
import { fill, plural } from "@/lib/format"
import copy from "./copy.json"

const t = copy.categories
const NONE = "none"

/** Campo con su botón. Enter guarda: no es un formulario porque también va dentro de uno. */
function NameField({ initial = "", submitLabel, autoFocus, onSave, onCancel }: {
  initial?: string
  submitLabel: string
  autoFocus?: boolean
  onSave: (name: string) => Promise<unknown>
  onCancel?: () => void
}) {
  const [name, setName] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const save = async () => {
    if (!name.trim() || saving) return
    setSaving(true)
    setError("")
    try {
      await onSave(name.trim())
      setName("")
    } catch (e) {
      setError((e as Error).message)
    }
    setSaving(false)
  }
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <div className="flex gap-2">
        <Input
          value={name}
          autoFocus={autoFocus}
          aria-label={t.newName}
          aria-invalid={!!error || undefined}
          placeholder={t.newName}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={60}
          className="h-11 md:h-9"
          onChange={e => setName(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter") {
              e.preventDefault()
              void save()
            } else if (e.key === "Escape" && onCancel) {
              e.stopPropagation()
              onCancel()
            }
          }}
        />
        <Button type="button" variant="primary" className="h-11 md:h-9" disabled={saving || !name.trim()} onClick={() => void save()}>{submitLabel}</Button>
        {onCancel && <Button type="button" variant="ghost" size="icon" className="size-11 md:size-9" aria-label={t.cancel} onClick={onCancel}><X /></Button>}
      </div>
      <FormError>{error}</FormError>
    </div>
  )
}

const create = (name: string) => mutate<Category>("POST", "/categories", { name })

export function CategoriesPanel() {
  const categories = useData(getCategories)
  const products = useData(getProducts)
  const [active, setActive] = useState<{ id: number; mode: "rename" | "remove" } | null>(null)

  return (
    <>
      <PanelHeader title={t.title} description={t.description} />
      <PanelBody>
        <NameField submitLabel={t.add} onSave={create} />
        {categories.length ? (
          <ul className="-my-2 divide-y">
            {categories.map(category => {
              const count = products.filter(p => p.categoryId === category.id).length
              const mode = active?.id === category.id ? active.mode : null
              return (
                <li key={category.id} className="flex min-h-14 items-center gap-2 py-1.5">
                  {mode === "rename" ? (
                    <NameField
                      autoFocus
                      initial={category.name}
                      submitLabel={t.save}
                      onSave={async name => { await mutate("PATCH", `/categories/${category.id}`, { name }); setActive(null) }}
                      onCancel={() => setActive(null)}
                    />
                  ) : mode === "remove" ? (
                    <RemoveQuestion category={category} count={count} onDone={() => setActive(null)} />
                  ) : (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium break-words">{category.name}</span>
                        <span className="block text-xs text-muted-foreground">{plural(count, copy.products[0], copy.products[1])}</span>
                      </span>
                      <Button variant="ghost" size="icon" className="size-11 md:size-9" aria-label={fill(t.rename, category)} onClick={() => setActive({ id: category.id, mode: "rename" })}><Pencil /></Button>
                      <Button variant="delete-soft" size="icon" className="size-11 md:size-9" aria-label={fill(t.remove, category)} onClick={() => setActive({ id: category.id, mode: "remove" })}><Trash2 /></Button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        ) : <p className="text-muted-foreground">{t.empty}</p>}
      </PanelBody>
    </>
  )
}

function RemoveQuestion({ category, count, onDone }: { category: Category; count: number; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const remove = async () => {
    setBusy(true)
    try {
      await mutate("DELETE", `/categories/${category.id}`)
      onDone()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-1 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-40 flex-1">{fill(count ? t.questionUsed[count === 1 ? 0 : 1] : t.question, { ...category, count })}</span>
        <Button autoFocus variant="neutral" className="h-11 md:h-9" disabled={busy} onClick={onDone}>{t.cancel}</Button>
        <Button variant="delete" className="h-11 md:h-9" disabled={busy} onClick={() => void remove()}>{t.confirm}</Button>
      </div>
      <FormError>{error}</FormError>
    </div>
  )
}

/** Elegir la categoría de un artículo, o crear una ahí mismo sin perder lo escrito. */
export function CategoryField({ value, onChange, disabled }: { value: number | null; onChange: (id: number | null) => void; disabled?: boolean }) {
  const categories = useData(getCategories)
  const [adding, setAdding] = useState(false)
  /** Recién creada: se muestra aunque la lista todavía se esté releyendo. */
  const [created, setCreated] = useState<Category | null>(null)
  const all = created && !categories.some(c => c.id === created.id) ? [...categories, created] : categories

  if (disabled) {
    return <FormField id="p-category" label={copy.category} className="flex-none"><Input id="p-category" disabled className="h-11 md:h-9" value={all.find(c => c.id === value)?.name ?? copy.noCategory} /></FormField>
  }
  return (
    <FormField id="p-category" label={copy.category} className="flex-none">
      {adding ? (
        <NameField
          autoFocus
          submitLabel={t.add}
          onSave={async name => {
            const category = await create(name)
            setCreated(category)
            onChange(category.id)
            setAdding(false)
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <div className="flex gap-2">
          <Choice
            id="p-category"
            value={value === null ? NONE : String(value)}
            onChange={v => onChange(v === NONE ? null : Number(v))}
            options={[{ value: NONE, label: copy.noCategory }, ...all.map(c => ({ value: String(c.id), label: c.name }))]}
            className="w-full min-w-0 flex-1 data-[size=default]:h-11 md:data-[size=default]:h-9"
          />
          <Button type="button" variant="outline" size="icon" className="size-11 md:size-9" aria-label={t.new} title={t.new} onClick={() => setAdding(true)}><Plus /></Button>
        </div>
      )}
    </FormField>
  )
}
