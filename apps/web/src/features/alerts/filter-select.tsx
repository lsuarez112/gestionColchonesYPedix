import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface Option { value: string; label: string }

/** Select con etiqueta para lectores de pantalla; `items` hace que el valor muestre su texto. */
export function FilterSelect({ value, onChange, options, label, className }: {
  value: string
  onChange: (value: string) => void
  options: Option[]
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
