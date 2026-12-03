import { Search } from "lucide-react"
import type { Seller } from "@/api/types"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import labels from "@/data/labels.json"
import copy from "./copy.json"
import { ALL, STATUS_FILTERS, type OrderSort } from "./order-utils"

interface Option { value: string; label: string }

/** Select con etiqueta visible para lectores de pantalla; `items` hace que el valor muestre su texto. */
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
        {options.map(o => <SelectItem key={o.value} value={o.value} className="max-md:min-h-11">{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

export const sellerOptions = (sellers: Seller[]): Option[] => [
  { value: ALL, label: copy.allSellers },
  ...sellers.map(s => ({ value: s.id, label: s.name })),
]

const statusLabels = { ...labels.orderStatus, open: copy.open, shortage: copy.shortage, all: copy.allStatuses }
export const statusOptions: Option[] = STATUS_FILTERS.map(s => ({ value: s, label: statusLabels[s] }))

export const sortOptions: Option[] = (Object.keys(copy.orderBy) as OrderSort[]).map(k => ({ value: k, label: copy.orderBy[k] }))

export function OrderSearch({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={className}>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={copy.search}
          aria-label={copy.search}
          className="pl-8 max-md:h-11"
        />
      </div>
    </div>
  )
}
