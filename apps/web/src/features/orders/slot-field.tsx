// Franja horaria de entrega: una de las de siempre (mañana, tarde, noche) o una escrita a mano.
import { useState } from "react"
import { Choice } from "@/components/domain/form-fields"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import copy from "./copy.json"

const t = copy.form
const OTHER = "__other"
/** "" es sin franja. */
const PRESETS = t.slots.slice(1)

export function SlotField({ id, value, onChange, className }: { id?: string; value: string; onChange: (value: string) => void; className?: string }) {
  // A medida: la eligieron recién, o el pedido ya traía una que no es de la lista.
  const [custom, setCustom] = useState(!!value && !PRESETS.includes(value))
  const choose = (v: string) => {
    setCustom(v === OTHER)
    onChange(v === OTHER || v === t.slots[0] ? "" : v)
  }
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <Choice
        className="h-9 w-full min-w-0"
        id={id}
        value={custom ? OTHER : value || t.slots[0]}
        onChange={choose}
        options={[...t.slots.map(s => ({ value: s, label: s })), { value: OTHER, label: t.otherSlot }]}
      />
      {custom && (
        <Input
          autoFocus={!value}
          aria-label={t.customSlot}
          placeholder={t.customSlotPlaceholder}
          className="h-9"
          maxLength={60}
          value={value}
          onChange={e => onChange(e.target.value)}
        />
      )}
    </div>
  )
}

/** Para ordenar por franja: la primera hora que aparece; sin franja, al final. */
export const slotHour = (slot: string | null) => Number(slot?.match(/\d+/)?.[0] ?? 99)
