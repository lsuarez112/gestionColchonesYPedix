// Lista que se arma escaneando (ingreso, salida, conteo o traslado) y se confirma una sola vez.
import { useState } from "react"
import { Minus, Plus, ScanLine, Trash2 } from "lucide-react"
import { getProducts, getStores, useData, type DocumentType, type Product, type StockDocument } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState, type EmptyAction } from "@/components/domain/empty-state"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fill, plural } from "@/lib/format"
import { createDocument, stockOf } from "@/lib/stock"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { itemLabel, lineKey } from "@/features/orders/order-rules"
import copy from "./copy.json"
import type { Line } from "./lines"
import { ActionBar, StoreSelect, type Say } from "./parts"
import type { Draft } from "./use-scan-session"

const t = copy.draft
const MAX_QUANTITY = 99_999
const QUANTITY = /^\d{0,5}$/

export function DraftView({ type, draft, onChange, onStore, onSaved, onClear, say, finished }: {
  type: DocumentType
  draft: Draft
  onChange: (change: Partial<Draft>) => void
  onStore: (id: string) => void
  onSaved: (document: StockDocument) => void
  onClear: () => void
  say: Say
  /** Cómo terminó la lista anterior. */
  finished: { title: string; action: EmptyAction } | null
}) {
  const products = useData(getProducts)
  const stores = useData(getStores).filter(s => s.active)
  const [saving, setSaving] = useState(false)
  const { lines, storeId, toStoreId, notes } = draft
  const count = type === "count"
  const rows = lines.map(line => {
    const product = products.find(p => p.sku === line.sku)
    const variant = product?.variants.find(v => v.id === line.variantId)?.name ?? (product?.variants.length ? copy.pick.plain : "")
    return {
      ...line,
      key: lineKey(line),
      product,
      name: itemLabel({ name: product?.name ?? line.sku, variant }),
      difference: line.quantity - (product ? stockOf(product, storeId, line.variantId ?? null).onHand : 0),
    }
  })
  const differences = rows.filter(r => r.difference !== 0).length
  const units = lines.reduce((sum, l) => sum + l.quantity, 0)
  const destinations = stores.filter(s => s.id !== storeId)
  const destination = destinations.find(s => s.id === toStoreId) ?? (destinations.length === 1 ? destinations[0] : undefined)

  const blocker =
    type === "transfer" && !destination ? t.missingDestination
    : type === "exit" && !notes.trim() ? t.missingReason
    : !count && lines.some(l => !l.quantity) ? t.missingQuantity
    : null

  const setQuantity = (key: string, quantity: number) =>
    onChange({ lines: lines.map(l => (lineKey(l) === key ? { ...l, quantity } : l)) })
  const remove = (key: string) => onChange({ lines: lines.filter(l => lineKey(l) !== key) })

  const save = async () => {
    setSaving(true)
    try {
      const { requestId } = draft
      const saved = await createDocument({
        requestId, type, items: lines,
        fromStoreId: type === "exit" || type === "transfer" ? storeId : undefined,
        toStoreId: type === "transfer" ? destination?.id : type === "exit" ? undefined : storeId,
        notes: notes.trim() || undefined,
      })
      // El servidor ya tenía este `requestId`: se cortó la señal en un intento anterior y después cambió la lista.
      const same = lines.every(l => saved.items.some(i => lineKey(i) === lineKey(l) && i.quantity === l.quantity)) && saved.items.length === lines.length
      if (!same) toast.warning(fill(t.savedBefore, saved), { description: t.savedBeforeDescription })
      onSaved(saved)
    } catch (error) {
      say(false, (error as Error).message)
    }
    setSaving(false)
  }

  return (
    <div className="flex flex-col gap-3">
      <ContentCard
        title={copy.modes[type]}
        bodyClassName="max-h-none"
        actions={lines.length > 0 && <Button variant="delete-soft" className="-mr-2.5 h-11" onClick={onClear}>{t.clear}</Button>}
      >
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
          <span className="text-muted-foreground">{t.storeLabel[type]}</span>
          <StoreSelect label={t.storeLabel[type]} value={storeId} stores={stores} onChange={onStore} className="w-full" />
          {type === "transfer" && (
            <>
              <span className="text-muted-foreground">{t.destination}</span>
              <StoreSelect label={t.destination} value={destination?.id ?? ""} stores={destinations} onChange={id => onChange({ toStoreId: id })} className="w-full" />
            </>
          )}
          {type === "exit" && (
            <>
              <label htmlFor="scan-reason" className="text-muted-foreground">{t.reason}</label>
              <Input id="scan-reason" value={notes} placeholder={t.reasonPlaceholder} maxLength={200} enterKeyHint="done" className="h-11 md:text-base" onChange={e => onChange({ notes: e.target.value })} onKeyDown={blurOnEnter} />
              <div className="col-span-2 grid grid-cols-3 gap-2">
                {t.reasons.map(reason => (
                  <Button key={reason} variant="secondary" className="h-11 px-1" aria-pressed={notes === reason} onClick={() => onChange({ notes: reason })}>{reason}</Button>
                ))}
              </div>
            </>
          )}
        </div>

        {rows.length === 0 ? (
          <EmptyState size="sm" icon={ScanLine} title={finished?.title ?? t.emptyTitle[type]} description={finished ? undefined : t.empty} action={finished?.action} className="pb-2" />
        ) : (
          <ul className="mt-3 flex flex-col divide-y border-t">
            {rows.map(({ key, ...row }) => (
              <li key={key} className="flex scroll-mt-80 items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 font-medium">{row.name}</p>
                  <StockNote type={type} storeId={storeId} {...row} />
                </div>
                <Stepper name={row.name} quantity={row.quantity} min={count ? 0 : 1} onChange={n => setQuantity(key, n)} onRemove={() => remove(key)} say={say} />
              </li>
            ))}
          </ul>
        )}
      </ContentCard>

      {lines.length > 0 && (
        <ActionBar>
          <Button variant="primary" className="flex-1" disabled={saving || !!blocker} onClick={save}>
            <span className="truncate">
              {saving ? t.saving
              : blocker ?? `${t.confirm[type]} · ${count ? (differences ? plural(differences, t.differences[0], t.differences[1]) : t.noDifferences) : plural(units, t.units[0], t.units[1])}`}
            </span>
          </Button>
        </ActionBar>
      )}
    </div>
  )
}

/** Qué dice el sistema del renglón: la diferencia en un conteo, lo disponible si sale. */
function StockNote({ type, storeId, product, variantId = null, quantity, difference }: Line & { type: DocumentType; storeId: string; product?: Product; difference: number }) {
  const stock = product ? stockOf(product, storeId, variantId) : { onHand: 0, available: 0 }
  const short = (type === "exit" || type === "transfer") && quantity > stock.available
  return (
    <p className={cn("text-[0.8125rem] text-muted-foreground", short && "font-medium text-delete-ink")}>
      {type === "entry" && fill(t.onHand, { n: stock.onHand })}
      {(type === "exit" || type === "transfer") && fill(t.available, { n: stock.available })}
      {type === "count" && (
        <>
          {fill(t.systemSays, { n: stock.onHand })} ·{" "}
          <span className={cn("font-medium", difference ? "text-warning-ink" : "text-accept-ink")}>
            {difference ? (difference > 0 ? "+" : "−") + Math.abs(difference) : t.matches}
          </span>
        </>
      )}
    </p>
  )
}

const blurOnEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
  if (event.key === "Enter") event.currentTarget.blur()
}

function Stepper({ name, quantity, min, onChange, onRemove, say }: { name: string; quantity: number; min: number; onChange: (n: number) => void; onRemove: () => void; say: Say }) {
  const last = quantity <= min
  /** Lo que se está escribiendo, y cuánto había antes. */
  const [edit, setEdit] = useState<{ text: string; before: number } | null>(null)
  const isCode = !!edit && !QUANTITY.test(edit.text)
  return (
    <div className="flex shrink-0 items-center rounded-lg border bg-card">
      <Button variant="ghost" size="icon" className="size-11" aria-label={fill(last ? t.remove : t.less, { name })} onClick={last ? onRemove : () => onChange(quantity - 1)}>
        {last ? <Trash2 /> : <Minus />}
      </Button>
      <Input
        inputMode="numeric"
        aria-label={fill(t.quantityOf, { name })}
        value={edit?.text ?? quantity}
        enterKeyHint="done"
        className="h-11 w-12 rounded-none border-0 bg-transparent px-0 text-center text-base font-semibold md:text-base"
        onFocus={e => e.currentTarget.select()}
        onBlur={() => {
          // La pistola leyó con el foco acá: un código no es una cantidad.
          if (isCode) say(false, t.codeInQuantity)
          setEdit(null)
        }}
        onKeyDown={blurOnEnter}
        onChange={e => {
          const text = e.target.value, before = edit?.before ?? quantity
          setEdit({ text, before })
          onChange(QUANTITY.test(text) ? Number(text) : before)
        }}
      />
      <Button variant="ghost" size="icon" className="size-11" aria-label={fill(t.more, { name })} onClick={() => onChange(Math.min(quantity + 1, MAX_QUANTITY))}>
        <Plus />
      </Button>
    </div>
  )
}
