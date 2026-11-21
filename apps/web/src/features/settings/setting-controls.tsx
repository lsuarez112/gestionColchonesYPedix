// Piezas de formulario que repiten todas las secciones de Configuración.
import { useState, type ReactNode } from "react"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { formatNumber, parseNumber } from "./use-config"

/** Una configuración: título y ayuda a la izquierda, el control a la derecha (debajo en el teléfono). */
export function SettingRow({ id, title, help, children }: { id?: string; title: ReactNode; help?: ReactNode; children: ReactNode }) {
  return (
    <Field orientation="responsive">
      <FieldContent>
        <FieldLabel htmlFor={id}>{title}</FieldLabel>
        {help && <FieldDescription>{help}</FieldDescription>}
      </FieldContent>
      {children}
    </Field>
  )
}

export const SettingGroup = FieldGroup

/** Número con unidad. Confirma al salir del campo o con Enter; la coma decimal es la de es-AR. */
export function NumberField({ id, value, unit, label, onCommit }: { id?: string; value: number; unit: string; label: string; onCommit: (value: number) => void }) {
  // Se vuelve a montar cuando el valor cambia desde afuera (Deshacer).
  return <NumberInput key={value} id={id} value={value} unit={unit} label={label} onCommit={onCommit} />
}

function NumberInput({ id, value, unit, label, onCommit }: { id?: string; value: number; unit: string; label: string; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(formatNumber(value))
  const commit = () => {
    const next = parseNumber(draft)
    setDraft(formatNumber(next))
    onCommit(next)
  }
  return (
    <div className="relative w-28! shrink-0">
      <Input
        id={id}
        value={draft}
        inputMode="decimal"
        aria-label={label}
        className="pr-8 text-right tabular-nums"
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur() }}
      />
      <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground" aria-hidden="true">{unit}</span>
    </div>
  )
}

export interface Option { value: string; label: string }

export function SelectField({ id, value, options, label, onChange, disabled, className }: {
  id?: string
  value: string
  options: Option[]
  label: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <Select items={options} value={value} onValueChange={v => v && onChange(v)} disabled={disabled}>
      <SelectTrigger id={id} aria-label={label} className={className ?? "w-full sm:w-56"}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
