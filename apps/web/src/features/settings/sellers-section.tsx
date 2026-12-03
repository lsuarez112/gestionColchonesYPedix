import { type CSSProperties, useState } from "react"
import { ArrowUp, Check, Store as StoreIcon, Users } from "lucide-react"
import { getSellers, getStores, mutate, type Seller, type Store, useData } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { SellerAvatar, sellerColor } from "@/components/domain/seller-avatar"
import { TextField } from "@/components/domain/text-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { FieldLegend, FieldSet } from "@/components/ui/field"
import { formatPhone } from "@/lib/format"
import { isAdmin } from "@/lib/session"
import copy from "./copy.json"
import { fill } from "./fill"
import { FormDialog } from "./form-dialog"
import { ItemRow, ListCard } from "./item-list"

const t = copy.sellers
const SERIES = [1, 2, 3, 4, 5]

export function SellersSection() {
  const sellers = useData(getSellers)
  const stores = useData(getStores)
  const admin = isAdmin()
  const [editing, setEditing] = useState<Seller | "new" | null>(null)
  // Un vendedor necesita al menos una tienda de donde descontar.
  const canAdd = admin && stores.some(s => s.active)

  return (
    <ListCard title={t.title} description={t.description} add={canAdd ? { label: t.add, onClick: () => setEditing("new") } : undefined}>
      {sellers.length ? (
        <ul className="divide-y">
          {sellers.map(seller => (
            <ItemRow
              key={seller.id}
              leading={<SellerAvatar seller={seller} />}
              name={seller.name}
              detail={seller.storeIds.map(id => stores.find(s => s.id === id)?.name ?? id).join(t.then)}
              onEdit={admin ? () => setEditing(seller) : undefined}
            />
          ))}
        </ul>
      ) : admin && !canAdd ? (
        <EmptyState size="sm" icon={StoreIcon} title={t.storesFirst} description={t.storesFirstDescription} action={{ label: t.goToStores, to: "?seccion=tiendas" }} />
      ) : (
        <EmptyState size="sm" icon={Users} title={t.empty} description={admin ? t.emptyAdmin : t.emptyOther} />
      )}
      {editing && <SellerDialog seller={editing === "new" ? null : editing} sellers={sellers} stores={stores} onClosed={() => setEditing(null)} />}
    </ListCard>
  )
}

/** WhatsApp pide el número con país: a uno argentino de 10 dígitos le falta el 549. */
const toWhatsApp = (phone: string) => {
  const digits = phone.replace(/\D/g, "")
  return digits.length === 10 ? `549${digits}` : digits
}

function SellerDialog({ seller, sellers, stores, onClosed }: { seller: Seller | null; sellers: Seller[]; stores: Store[]; onClosed: () => void }) {
  const choices = stores.filter(s => s.active || seller?.storeIds.includes(s.id))
  const [storeIds, setStoreIds] = useState(seller?.storeIds ?? (choices.length === 1 ? [choices[0].id] : []))
  // El primer color que no usa nadie. Fijo mientras está abierto: releer los datos no lo cambia.
  const [series] = useState(seller?.series ?? SERIES.find(n => !sellers.some(s => s.series === n)) ?? 1)

  const save = async (data: FormData) => {
    if (!storeIds.length) throw new Error(t.storesRequired)
    const body = {
      name: data.get("name"),
      zone: data.get("zone"),
      contactName: data.get("contactName"),
      phone: toWhatsApp(String(data.get("phone"))),
      series: Number(data.get("series")),
      storeUrl: data.get("storeUrl"),
      adminUrl: data.get("adminUrl"),
      storeIds,
    }
    if (seller) await mutate("PATCH", `/sellers/${seller.id}`, body)
    else await mutate("POST", "/sellers", body)
  }

  return (
    <FormDialog title={seller ? fill(copy.edit, seller) : t.add} onSubmit={save} onClosed={onClosed}>
      <TextField name="name" label={t.name} defaultValue={seller?.name} autoComplete="off" maxLength={120} required />
      <StorePicker stores={choices} value={storeIds} onChange={setStoreIds} />
      <TextField name="phone" type="tel" label={t.phone} hint={t.phoneHint} defaultValue={seller?.phone && formatPhone(seller.phone)} autoComplete="off" maxLength={40} />
      <TextField name="contactName" label={t.contactName} defaultValue={seller?.contactName} autoComplete="off" maxLength={120} />
      <TextField name="zone" label={t.zone} defaultValue={seller?.zone} autoComplete="off" maxLength={120} />
      <FieldSet className="gap-0">
        <FieldLegend variant="label" className="mb-0">{t.color}</FieldLegend>
        <div className="-ml-2 flex">
          {SERIES.map(n => (
            <label key={n} className="relative grid size-11 place-items-center">
              <input type="radio" name="series" value={n} defaultChecked={n === series} aria-label={fill(t.colorLabel, { n })} className="peer sr-only" />
              <span
                style={{ "--c": sellerColor({ series: n }) } as CSSProperties}
                className="grid size-7 place-items-center rounded-full bg-(--c) text-background outline-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-ring [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100"
              >
                <Check className="size-4" />
              </span>
            </label>
          ))}
        </div>
      </FieldSet>
      <TextField name="storeUrl" type="url" label={t.storeUrl} defaultValue={seller?.storeUrl} placeholder="https://" autoComplete="off" maxLength={500} />
      <TextField name="adminUrl" type="url" label={t.adminUrl} defaultValue={seller?.adminUrl} placeholder="https://" autoComplete="off" maxLength={500} />
    </FormDialog>
  )
}

/** Las tiendas elegidas, en orden de preferencia, y debajo las demás. */
function StorePicker({ stores, value, onChange }: { stores: Store[]; value: string[]; onChange: (ids: string[]) => void }) {
  const ordered = [...value.flatMap(id => stores.find(s => s.id === id) ?? []), ...stores.filter(s => !value.includes(s.id))]
  const moveUp = (i: number) => onChange([...value.slice(0, i - 1), value[i], value[i - 1], ...value.slice(i + 1)])

  return (
    <FieldSet className="gap-1">
      <FieldLegend variant="label" className="mb-0">{t.stores}</FieldLegend>
      <p className="text-[0.8125rem] text-muted-foreground">{t.storesHint}</p>
      <ul>
        {ordered.map(store => {
          const position = value.indexOf(store.id)
          return (
            <li key={store.id} className="flex items-center gap-2">
              <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                <Checkbox
                  checked={position >= 0}
                  onCheckedChange={checked => onChange(checked ? [...value, store.id] : value.filter(id => id !== store.id))}
                />
                <span className="truncate">{store.name}</span>
                {!store.active && <Badge variant="neutral">{copy.inactive}</Badge>}
                {position === 0 && <Badge variant="success">{t.preferred}</Badge>}
              </label>
              {position > 0 && (
                <Button type="button" variant="ghost" className="size-11" aria-label={fill(t.moveUp, store)} onClick={() => moveUp(position)}>
                  <ArrowUp />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </FieldSet>
  )
}
