import { Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/** Buscador con lupa; `label` es también el texto de ayuda. Ocupa el ancho que dejan los filtros de al lado. `className` va en el contenedor. */
export function SearchField({ label, value, onChange, className }: { label: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <div className={cn("relative w-full md:w-auto md:min-w-56 md:flex-1", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" value={value} placeholder={label} aria-label={label} onChange={e => onChange(e.target.value)} className="pl-8 max-md:h-11" />
    </div>
  )
}
