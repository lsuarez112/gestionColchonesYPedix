import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export interface ChoiceOption { value: string; label: string }

/** Select con rótulo accesible; `items` hace que el valor muestre su texto y no el valor crudo. */
export function Choice({ value, onChange, options, label, className }: {
  value: string
  onChange: (value: string) => void
  options: ChoiceOption[]
  label: string
  className?: string
}) {
  return (
    <Select value={value} onValueChange={v => v != null && onChange(String(v))} items={options}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
