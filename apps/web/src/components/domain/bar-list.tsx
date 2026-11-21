import type { CSSProperties, ReactNode } from "react"
import { Link } from "react-router"
import { m } from "motion/react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { durations, easings } from "@/lib/motion"
import { cn } from "@/lib/utils"

export interface BarSegment {
  value: number
  /** Variable CSS o token. */
  color: string
  label: string
}

export interface BarListItem {
  id: string
  /** Nombre arriba de la barra: entra entero en el teléfono (critica.md, Móvil). */
  label: ReactNode
  /** Valor ya formateado, a la derecha del nombre. */
  value: ReactNode
  /** Una o más partes (apiladas). Vacío = sin dato: la barra no se dibuja y `value` lo explica. */
  segments: BarSegment[]
  /** Detalle al tocar la fila (tabla filtrada). */
  to?: string
  /** Texto del tooltip; por defecto, cada parte con su valor. */
  tooltip?: ReactNode
  /** Aclaración debajo de la barra, a todo el ancho ("sin conexión: puede estar desactualizado"). */
  note?: ReactNode
}

/**
 * Barras horizontales con el nombre arriba y la barra a todo el ancho. Para comparar magnitudes
 * entre pocas categorías de nombre largo (tiendas), donde un eje lateral cortaría los nombres.
 * Las partes se separan con 2 px de la superficie; los extremos llevan radio de 4 px.
 */
export function BarList({ items, max, formatSegment, className }: { items: BarListItem[]; max?: number; formatSegment?: (value: number) => string; className?: string }) {
  const top = max ?? Math.max(1, ...items.map(i => i.segments.reduce((s, p) => s + p.value, 0)))
  return (
    <ul className={cn("flex flex-col gap-3", className)}>
      {items.map((item, index) => {
        const total = item.segments.reduce((s, p) => s + p.value, 0)
        const parts = item.segments.filter(p => p.value > 0)
        const row = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-[0.8125rem]">
              <span className="min-w-0 truncate">{item.label}</span>
              <span className="shrink-0 font-medium tabular-nums">{item.value}</span>
            </span>
            <span className="relative block h-2 w-full overflow-hidden rounded-[4px] bg-muted">
              {total > 0 && (
                <m.span
                  className="absolute inset-y-0 left-0 flex origin-left gap-0.5"
                  style={{ width: `${(total / top) * 100}%` }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: durations.slow * 2, ease: easings.out, delay: index * 0.04 }}
                >
                  {parts.map(p => (
                    <span
                      key={p.label}
                      className="h-full rounded-[4px] bg-(--c)"
                      style={{ "--c": p.color, flexGrow: p.value, flexBasis: 0 } as CSSProperties}
                    />
                  ))}
                </m.span>
              )}
            </span>
            {item.note && <span className="text-xs text-delete-ink">{item.note}</span>}
          </>
        )
        const tip = item.tooltip ?? (parts.length > 1 ? parts.map(p => `${p.label}: ${formatSegment ? formatSegment(p.value) : p.value}`).join(" · ") : null)
        const className = "flex flex-col gap-1.5 rounded-lg px-2 py-1.5 -mx-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        const body = item.to
          ? <Link to={item.to} className={cn(className, "hover:bg-muted/60")}>{row}</Link>
          : <div className={className}>{row}</div>
        return (
          <li key={item.id}>
            {tip ? (
              <Tooltip>
                <TooltipTrigger render={body} />
                <TooltipContent>{tip}</TooltipContent>
              </Tooltip>
            ) : body}
          </li>
        )
      })}
    </ul>
  )
}
