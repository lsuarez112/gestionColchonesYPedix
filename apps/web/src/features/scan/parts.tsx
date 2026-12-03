// Piezas que comparten las vistas de /escanear.
import { useEffect, type ReactNode } from "react"
import { Check, PackageX, RefreshCw, X } from "lucide-react"
import { useDataRefresh, type Store } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import type { Picked } from "./lines"

/** Completa los {marcadores} de un texto. */
export const fill = (text: string, values: object) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String((values as Record<string, unknown>)[key]))

/** Muestra qué pasó con una lectura o un guardado, sobre la cámara. Devuelve `ok`. */
export type Say = (ok: boolean, text: string) => boolean

export function StoreSelect({ label, value, stores, onChange, className }: {
  label: string
  value: string
  stores: Store[]
  onChange: (id: string) => void
  className?: string
}) {
  return (
    <Select items={stores.map(s => ({ value: s.id, label: s.name }))} value={value || null} disabled={!stores.length} onValueChange={v => v && onChange(v)}>
      <SelectTrigger aria-label={label} className={cn("min-w-0 text-base data-[size=default]:h-11", className)}>
        <SelectValue placeholder={stores.length ? copy.draft.choose : copy.draft.noOther} />
      </SelectTrigger>
      <SelectContent>
        {stores.map(s => <SelectItem key={s.id} value={s.id} className="min-h-11 text-base">{s.name}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

/** Acción principal, siempre al alcance del pulgar y sobre la barra inferior. */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex gap-2 rounded-xl bg-background/85 p-2 shadow-raised ring-1 ring-foreground/10 backdrop-blur-md md:bottom-4 [&>*]:h-12 [&>*]:min-w-0 [&>*]:text-base">
      {children}
    </div>
  )
}

export function CloseButton({ onClick }: { onClick: () => void }) {
  return <Button variant="ghost" size="icon" className="-mt-2 -mr-2 size-11" aria-label={copy.close} onClick={onClick}><X /></Button>
}

/** Lo leído no está entre los datos: puede ser de recién, así que se vuelve a leer antes de darlo por perdido. */
export function NotFound({ title, description, onClose }: { title: string; description?: string; onClose: () => void }) {
  const { refresh, refreshing } = useDataRefresh()
  useEffect(refresh, [refresh])
  return (
    <EmptyState
      size="sm"
      icon={PackageX}
      tone="warning"
      title={refreshing ? copy.order.searching : title}
      description={refreshing ? undefined : description}
      action={{ label: copy.retry, icon: RefreshCw, onClick: refresh }}
      secondaryAction={{ label: copy.close, onClick: onClose }}
    />
  )
}

/** Renglones que se tildan escaneando; tocar uno lo tilda o destilda entero. */
export function PickList({ items, picked, onPick }: {
  items: { sku: string; name: string; quantity: number }[]
  picked: Picked
  /** Sin esto, la lista es solo de lectura. */
  onPick?: (sku: string, quantity: number) => void
}) {
  return (
    <ul className="flex flex-col divide-y">
      {items.map(item => {
        const n = Math.min(picked[item.sku] ?? 0, item.quantity), done = n === item.quantity
        const text = (
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 font-medium">{item.name}</span>
            <span className="block truncate text-[0.8125rem] text-muted-foreground">{item.sku}</span>
          </span>
        )
        if (!onPick) {
          return <li key={item.sku} className="flex items-center gap-3 py-2.5">{text}<span className="text-base font-semibold">{item.quantity}</span></li>
        }
        return (
          <li key={item.sku}>
            <button
              type="button"
              role="checkbox"
              aria-checked={done ? true : n ? "mixed" : false}
              className="flex min-h-14 w-full items-center gap-3 rounded-lg py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onClick={() => onPick(item.sku, done ? 0 : item.quantity)}
            >
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border-2", done && "border-accept bg-accept text-accept-foreground", !done && n > 0 && "border-accept")}>
                {done && <Check className="size-4" />}
              </span>
              {text}
              <span className={cn("shrink-0 text-base font-semibold", done && "text-accept-ink")}>{fill(copy.pick.of, { n, total: item.quantity })}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
