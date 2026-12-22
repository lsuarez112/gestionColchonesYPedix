import { Truck } from "lucide-react"
import { cn } from "@/lib/utils"

/** Logo de la app. El mismo camión está en public/icon.svg y en los PNG de la instalación. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground", className)}>
      <Truck className="size-4.5" />
    </span>
  )
}
