import type { ReactNode } from "react"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/** Campo con rótulo, ayuda y error. El control lleva `id={id}` y, si hay error, `aria-describedby={`${id}-help`}`. */
export function FormField({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Label htmlFor={id} className="text-[0.8125rem]">{label}</Label>
      {children}
      {(error || hint) && <p id={`${id}-help`} className={error ? "text-xs text-delete-ink" : "text-xs text-muted-foreground"}>{error || hint}</p>}
    </div>
  )
}

export function Choice({ id, label, value, onChange, options, placeholder, invalid, className }: {
  id?: string
  /** Nombre accesible, cuando no hay un rótulo a la vista. */
  label?: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  placeholder?: string
  invalid?: boolean
  className?: string
}) {
  return (
    <Select value={value || null} onValueChange={v => v != null && onChange(v)} items={options}>
      <SelectTrigger id={id} aria-label={label} aria-invalid={invalid || undefined} className={className}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map(o => <SelectItem key={o.value} value={o.value} className="min-h-11 md:min-h-8">{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
