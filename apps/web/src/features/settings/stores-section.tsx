import { useState } from "react"
import { Store as StoreIcon } from "lucide-react"
import { getStores, mutate, type Store, useData } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { TextField } from "@/components/domain/text-field"
import { Badge } from "@/components/ui/badge"
import { fill } from "@/lib/format"
import { isAdmin } from "@/lib/session"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { FormDialog, SwitchField } from "./form-dialog"
import { ItemRow, ListCard } from "./item-list"

const t = copy.stores

export function StoresSection() {
  const stores = useData(getStores)
  const admin = isAdmin()
  const [editing, setEditing] = useState<Store | "new" | null>(null)

  return (
    <ListCard title={t.title} description={t.description} add={admin ? { label: t.add, onClick: () => setEditing("new") } : undefined}>
      {stores.length ? (
        <ul className="divide-y">
          {stores.map(store => (
            <ItemRow
              key={store.id}
              leading={
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <StoreIcon className="size-4" />
                </span>
              }
              name={store.name}
              badge={!store.active && <Badge variant="neutral">{copy.inactive}</Badge>}
              detail={store.address}
              onEdit={admin ? () => setEditing(store) : undefined}
            />
          ))}
        </ul>
      ) : (
        <EmptyState size="sm" icon={StoreIcon} title={t.empty} description={admin ? t.emptyAdmin : t.emptyOther} />
      )}
      {editing && <StoreDialog store={editing === "new" ? null : editing} onClosed={() => setEditing(null)} />}
    </ListCard>
  )
}

function StoreDialog({ store, onClosed }: { store: Store | null; onClosed: () => void }) {
  const save = async (data: FormData) => {
    const body = { name: data.get("name"), address: data.get("address") }
    if (store) await mutate("PATCH", `/stores/${store.id}`, { ...body, active: data.has("active") })
    else await mutate("POST", "/stores", body)
  }
  return (
    <FormDialog
      title={store ? fill(copy.edit, store) : t.add}
      onSubmit={save}
      onClosed={onClosed}
      remove={store ? {
        label: t.remove,
        question: fill(t.removeQuestion, store),
        text: t.removeText,
        onConfirm: async () => {
          await mutate("DELETE", `/stores/${store.id}`)
          toast.success(fill(copy.removed, store))
        },
      } : undefined}
    >
      <TextField name="name" label={t.name} defaultValue={store?.name} autoComplete="off" enterKeyHint="next" maxLength={120} required />
      <TextField name="address" label={t.address} defaultValue={store?.address} autoComplete="off" enterKeyHint="done" maxLength={300} />
      {store && <SwitchField name="active" label={t.active} hint={t.activeHint} defaultChecked={store.active} />}
    </FormDialog>
  )
}
