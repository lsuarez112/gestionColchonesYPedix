import { useState } from "react"
import { ArrowUp, Store as StoreIcon, Users } from "lucide-react"
import { getOrders, getSellers, getStores, mutate, type Seller, type Store, useData } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { SellerAvatar } from "@/components/domain/seller-avatar"
import { TextField } from "@/components/domain/text-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { PanelBlock } from "@/features/stock/panel-dialog"
import { fill, formatPhone } from "@/lib/format"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { FormDialog, SwitchField } from "./form-dialog"
import { ItemRow, ListCard } from "./item-list"
import { SellerColorField, SERIES } from "./seller-color-field"

const t = copy.sellers

export function SellersSection() {
  const sellers = useData(getSellers)
  const stores = useData(getStores)
  const editable = can("sellers", "edit")
  const [editing, setEditing] = useState<Seller | "new" | null>(null)
  // Un vendedor necesita al menos una tienda de donde descontar.
  const canAdd = editable && stores.some(s => s.active)

  return (
    <ListCard title={t.title} description={t.description} add={canAdd ? { label: t.add, onClick: () => setEditing("new") } : undefined}>
      {sellers.length ? (
        <ul className="divide-y">
          {sellers.map(seller => (
            <ItemRow
              key={seller.id}
              leading={<SellerAvatar seller={seller} />}
              name={seller.name}
              badge={!seller.active && <Badge variant="neutral">{t.inactive}</Badge>}
              detail={seller.storeIds.map(id => stores.find(s => s.id === id)?.name ?? id).join(t.then)}
              onEdit={editable ? () => setEditing(seller) : undefined}
            />
          ))}
        </ul>
      ) : editable && !canAdd ? (
        <EmptyState size="sm" icon={StoreIcon} title={t.storesFirst} description={t.storesFirstDescription} action={{ label: t.goToStores, to: "?seccion=tiendas" }} />
      ) : (
        <EmptyState size="sm" icon={Users} title={t.empty} description={editable ? t.emptyAdmin : t.emptyOther} />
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
  const orders = useData(getOrders)
  const [active, setActive] = useState(seller?.active ?? true)
  const deactivating = !!seller?.active && !active
  // Los mismos que cancela la API: con la mercadería ya afuera, el pedido sigue su curso.
  const cancels = deactivating ? orders.filter(o => o.sellerId === seller.id && (o.status === "pending" || o.status === "confirmed")).length : 0
  // Desactivar cancela pedidos: pide también ese permiso. Reactivar, no.
  const canToggle = !seller?.active || can("cancel", "edit")
  const choices = stores.filter(s => s.active || seller?.storeIds.includes(s.id))
  // El primer color que no usa nadie. Fijo mientras está abierto: releer los datos no lo cambia.
  const [color] = useState(() => ({ series: seller?.series ?? SERIES.find(n => !sellers.some(s => !s.color && s.series === n)) ?? 1, color: seller?.color ?? null }))

  const save = async (data: FormData) => {
    const storeIds = data.getAll("storeIds")
    if (!storeIds.length) throw new Error(t.storesRequired)
    const body = {
      name: data.get("name"),
      publicName: data.get("publicName"),
      zone: data.get("zone"),
      contactName: data.get("contactName"),
      phone: toWhatsApp(String(data.get("phone"))),
      series: color.series,
      color: data.get("color") || null,
      storeUrl: data.get("storeUrl"),
      adminUrl: data.get("adminUrl"),
      storeIds,
    }
    if (seller) {
      const { cancelledOrders: n } = await mutate<{ cancelledOrders: number }>("PATCH", `/sellers/${seller.id}`, { ...body, active })
      if (deactivating) toast.success(fill(t.deactivated, seller), { description: n ? fill(t.cancelled[n === 1 ? 0 : 1], { count: n }) : undefined })
    } else await mutate("POST", "/sellers", body)
  }

  return (
    <FormDialog
      wide
      title={seller ? fill(copy.edit, seller) : t.add}
      submitLabel={cancels ? fill(t.deactivateAndCancel[cancels === 1 ? 0 : 1], { count: cancels }) : undefined}
      destructive={cancels > 0}
      onSubmit={save}
      onClosed={onClosed}
      remove={seller ? {
        label: t.remove,
        question: fill(t.removeQuestion, seller),
        text: t.removeText,
        onConfirm: async () => {
          await mutate("DELETE", `/sellers/${seller.id}`)
          toast.success(fill(copy.removed, seller))
        },
      } : undefined}
    >
      {/* Dos columnas, como el detalle del pedido: en escritorio entra sin scroll. Con mouse los campos son más bajos. */}
      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2 md:[&_[data-slot=input]]:h-9">
        <PanelBlock title={t.data}>
          <div className="grid grid-cols-[11fr_9fr] gap-x-3 gap-y-3.5 md:grid-cols-2">
            <div className="col-span-2">
              <TextField name="name" label={t.name} defaultValue={seller?.name} autoComplete="off" maxLength={120} required />
            </div>
            <TextField name="publicName" label={t.publicName} hint={t.publicNameHint} defaultValue={seller?.publicName} autoComplete="off" maxLength={120} />
            <TextField name="phone" type="tel" label={t.phone} placeholder={t.phonePlaceholder} defaultValue={seller?.phone && formatPhone(seller.phone)} autoComplete="off" maxLength={40} />
            <TextField name="contactName" label={t.contactName} defaultValue={seller?.contactName} autoComplete="off" maxLength={120} />
            <TextField name="zone" label={t.zone} defaultValue={seller?.zone} autoComplete="off" maxLength={120} />
            <SellerColorField initial={color} />
          </div>
        </PanelBlock>
        <StorePicker stores={choices} initial={seller?.storeIds ?? (choices.length === 1 ? [choices[0].id] : [])} />
        <div className="md:col-span-2">
          <PanelBlock title={t.links}>
            <div className="grid gap-x-8 gap-y-3.5 md:grid-cols-2">
              <TextField name="storeUrl" type="url" label={t.storeUrl} defaultValue={seller?.storeUrl} placeholder="https://" autoComplete="off" maxLength={500} />
              <TextField name="adminUrl" type="url" label={t.adminUrl} defaultValue={seller?.adminUrl} placeholder="https://" autoComplete="off" maxLength={500} />
            </div>
          </PanelBlock>
        </div>
        {seller && (
          <div className="border-t pt-3 md:col-span-2">
            <SwitchField
              label={t.active}
              hint={!canToggle ? t.activeNoAccess : deactivating ? (cancels ? fill(t.willCancel[cancels === 1 ? 0 : 1], { count: cancels }) : t.willCancelNone) : t.activeHint}
              checked={active}
              disabled={!canToggle}
              onCheckedChange={setActive}
            />
          </div>
        )}
      </div>
    </FormDialog>
  )
}

/** Las tiendas elegidas, en orden de preferencia, y debajo las demás. Guarda su estado: tildar no redibuja el resto del formulario. */
function StorePicker({ stores, initial }: { stores: Store[]; initial: string[] }) {
  const [value, onChange] = useState(initial)
  const ordered = [...value.flatMap(id => stores.find(s => s.id === id) ?? []), ...stores.filter(s => !value.includes(s.id))]
  const moveUp = (i: number) => onChange([...value.slice(0, i - 1), value[i], value[i - 1], ...value.slice(i + 1)])

  return (
    <PanelBlock title={t.stores}>
      {value.map(id => <input key={id} type="hidden" name="storeIds" value={id} />)}
      <p className="text-[0.8125rem] text-muted-foreground">{t.storesHint}</p>
      <ul>
        {ordered.map(store => {
          const position = value.indexOf(store.id)
          return (
            <li key={store.id} className="flex items-center gap-2">
              <label className="flex min-h-11 min-w-0 md:min-h-9 flex-1 items-center gap-3">
                <Checkbox
                  checked={position >= 0}
                  onCheckedChange={checked => onChange(checked ? [...value, store.id] : value.filter(id => id !== store.id))}
                />
                <span className="truncate">{store.name}</span>
                {!store.active && <Badge variant="neutral">{copy.inactive}</Badge>}
                {position === 0 && <Badge variant="success">{t.preferred}</Badge>}
              </label>
              {position > 0 && (
                <Button type="button" variant="ghost" className="size-11 md:size-9" aria-label={fill(t.moveUp, store)} onClick={() => moveUp(position)}>
                  <ArrowUp />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </PanelBlock>
  )
}
