import type { ReactNode } from "react"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

/** Campo con rótulo, ayuda y error. El control lleva `id={id}` y, si hay error, `aria-describedby={`${id}-help`}`. */
export function FormField({ id, label, hint, error, className, children }: { id: string; label: string; hint?: ReactNode; error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="text-[0.8125rem]">{label}</Label>
      {children}
      {(error || hint) && <p id={`${id}-help`} className={error ? "text-xs text-delete-ink" : "text-xs text-muted-foreground"}>{error || hint}</p>}
    </div>
  )
}

/** Select de un valor; muestra el rótulo de la opción y no el valor crudo. */
export function Choice<T extends string>({ id, label, value, onChange, options, placeholder, invalid, className }: {
  id?: string
  /** Nombre accesible, cuando no hay un rótulo a la vista. */
  label?: string
  value: T | ""
  onChange: (value: T) => void
  options: { value: T; label: string }[]
  placeholder?: string
  invalid?: boolean
  className?: string
}) {
  return (
    // Con `placeholder`, "" es que todavía no se eligió.
    <Select<string> value={placeholder && !value ? null : value} onValueChange={v => v != null && onChange(v as T)} items={options}>
      <SelectTrigger id={id} aria-label={label} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-help` : undefined} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        {options.map(o => <SelectItem key={o.value} value={o.value} className="min-h-11 md:min-h-8">{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
