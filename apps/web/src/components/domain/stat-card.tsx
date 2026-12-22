import { createContext, type ReactNode, useContext } from "react"
import { Link } from "react-router"
import { ArrowDown, ArrowUp } from "lucide-react"
import { formatPercent } from "@/lib/format"
import { cn } from "@/lib/utils"
import { ContentCard } from "./content-card"
import { RollingNumber } from "./rolling-number"

interface StatCardProps {
  label: string
  /** Un número rueda al cambiar (con `format`); para algo armado, un nodo. */
  value: ReactNode
  format?: "number" | "currency" | "percent"
  /** Variación % frente al período anterior; null = sin datos previos. */
  change?: number | null
  /** Para cancelados: bajar es bueno, así que el color se invierte (la flecha sigue diciendo hacia dónde fue). */
  lowerIsBetter?: boolean
  /** Texto después de la variación ("frente a ayer a esta hora") o nota propia si no hay variación. */
  footnote?: ReactNode
  /** Sparkline u otro gráfico chico. */
  chart?: ReactNode
  /** Enlace al detalle (tabla filtrada), en el pie estándar como botón de tipo link. */
  to?: string
  linkLabel?: string
  className?: string
}

const InGrid = createContext(false)

/**
 * Fila de indicadores. Desde sm, una tarjeta por indicador; en el teléfono, una sola tarjeta 2×2: cada
 * indicador pierde su marco, su gráfico chico y su pie, y la celda entera lleva al detalle (ocupaban
 * una pantalla entera de alto). Con un número impar, el último ocupa las dos columnas.
 */
export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <InGrid value>
      <div
        data-tour="stats"
        className={cn(
          "grid grid-cols-2 gap-4",
          "max-sm:gap-0 max-sm:overflow-hidden max-sm:rounded-xl max-sm:bg-panel max-sm:shadow-card max-sm:ring-1 max-sm:ring-foreground/10",
          // Separadores entre celdas: a la derecha de la columna izquierda y abajo de todas (el de la última fila queda afuera).
          "max-sm:[&>*]:border-b max-sm:[&>*:nth-child(odd):not(:last-child)]:border-r max-sm:[&>*:last-child:nth-child(odd)]:col-span-2 max-sm:[&>*]:-mb-px",
          className,
        )}
      >
        {children}
      </div>
    </InGrid>
  )
}

/** Indicador: misma estructura que cualquier tarjeta (encabezado, cuerpo, pie), en tamaño chico. */
export function StatCard({ label, value, format, change, lowerIsBetter, footnote, chart, to, linkLabel, className }: StatCardProps) {
  const inGrid = useContext(InGrid)
  return (
    <ContentCard
      size="sm"
      title={label}
      to={to}
      linkLabel={linkLabel}
      className={cn(
        inGrid && "max-sm:rounded-none max-sm:bg-transparent max-sm:shadow-none max-sm:ring-0 max-sm:[--card-spacing:--spacing(3.5)] max-sm:[&_[data-slot=card-footer]]:hidden",
        className,
      )}
    >
      <div className="flex flex-col gap-2 max-sm:gap-1">
        <div className="flex items-end justify-between gap-3">
          <b className={cn("shrink-0 text-2xl font-semibold tracking-tight whitespace-nowrap tabular-nums", inGrid && "max-sm:text-xl")}>{typeof value === "number" ? <RollingNumber value={value} format={format} /> : value}</b>
          {chart && <div className={cn("max-w-24 min-w-10 flex-1", inGrid && "max-sm:hidden")}>{chart}</div>}
        </div>
        {(change !== undefined || footnote) && (
          <span className="text-xs text-muted-foreground text-pretty">
            {change !== undefined && <Change value={change} lowerIsBetter={lowerIsBetter} />}
            {footnote && change !== null && <> {footnote}</>}
          </span>
        )}
      </div>
      {/* Teléfono: sin pie, la celda entera es el enlace al detalle. */}
      {inGrid && to && <Link to={to} aria-label={`${label}: ${linkLabel ?? ""}`} className="absolute inset-0 sm:hidden" />}
    </ContentCard>
  )
}

/** ▲ 4,2 % en verde (o rojo si bajar es bueno y subió). El número queda en tinta normal. */
export function Change({ value, lowerIsBetter = false }: { value: number | null; lowerIsBetter?: boolean }) {
  if (value === null) return <span>Sin datos previos</span>
  const up = value >= 0
  const good = Math.abs(value) < 0.05 ? null : up !== lowerIsBetter
  const Icon = up ? ArrowUp : ArrowDown
  return (
    <span className="inline-flex items-center gap-0.5 text-foreground tabular-nums">
      <Icon className={cn("size-3.5", good === true && "text-accept", good === false && "text-delete")} aria-hidden="true" />
      <span className="sr-only">{up ? "Subió" : "Bajó"}</span>
      {formatPercent(Math.abs(value))}
    </span>
  )
}
