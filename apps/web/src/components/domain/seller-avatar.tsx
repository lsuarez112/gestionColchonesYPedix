import type { CSSProperties } from "react"
import type { Seller } from "@/api/types"
import { initials } from "@/lib/format"
import { cn } from "@/lib/utils"

type Colored = Pick<Seller, "series" | "color">

/** Color de identidad del vendedor (el propio o la variable CSS de su serie), para avatares, puntos y gráficos. */
export const sellerColor = (seller: Colored) => seller.color ?? `var(--series-${seller.series})`

const withColor = (seller: Colored) => ({ "--c": sellerColor(seller) }) as CSSProperties

/** Iniciales con el color del vendedor: nunca depende solo del color (critica.md, Configuración). */
export function SellerAvatar({ seller, className }: { seller: Seller; className?: string }) {
  return (
    <span
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg border-2 border-(--c) bg-[color-mix(in_oklch,var(--c)_12%,transparent)] text-xs font-semibold",
        className,
      )}
      style={withColor(seller)}
      aria-hidden="true"
    >
      {initials(seller.name)}
    </span>
  )
}

/** Cuadradito de color delante del nombre del vendedor en tablas y listas. */
export function SellerDot({ seller, className }: { seller: Colored; className?: string }) {
  return <i className={cn("inline-block size-2 shrink-0 rounded-[2px] bg-(--c)", className)} style={withColor(seller)} aria-hidden="true" />
}

/** Nombre del vendedor con su punto de color. */
export function SellerName({ seller, className }: { seller: Seller; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <SellerDot seller={seller} />
      <span className="truncate">{seller.name}</span>
    </span>
  )
}
