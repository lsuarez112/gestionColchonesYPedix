import type { CSSProperties, ReactNode } from "react"
import { Link } from "react-router"
import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

interface ContentCardProps {
  /** Dónde se detiene el tutorial de la pantalla (components/layout/tour.tsx). */
  tour?: string
  title: ReactNode
  description?: ReactNode
  /** A la derecha del encabezado (un badge, un filtro chico). */
  headerAction?: ReactNode
  children: ReactNode
  /** Leyenda fija entre el cuerpo y el pie: no se va con el scroll. */
  legend?: ReactNode
  /** Navegación al detalle (tabla filtrada): botón de tipo link a la izquierda del pie. */
  to?: string
  linkLabel?: string
  /** Acciones (botones) a la derecha del pie. */
  actions?: ReactNode
  /** Texto chico a la izquierda del pie, cuando no hay enlace (p. ej. una aclaración). */
  footerNote?: ReactNode
  /** Alto máximo del cuerpo antes de hacer scroll. Por defecto max-h-80. */
  bodyClassName?: string
  /** sm: indicadores (rótulo chico y menos aire). */
  size?: "default" | "sm"
  className?: string
}

/**
 * La única forma de tarjeta: encabezado, cuerpo con ScrollArea y pie de alto fijo con separador
 * con margen. Navegar va como botón de tipo link; actuar, como botón.
 */
export function ContentCard({ title, description, headerAction, children, legend, to, linkLabel, actions, footerNote, bodyClassName, size = "default", className, tour }: ContentCardProps) {
  const sm = size === "sm"
  return (
    <Card
      data-tour={tour}
      size={size}
      className={cn("min-w-0 gap-0 py-0 [--card-spacing:--spacing(5)] data-[size=sm]:[--card-spacing:--spacing(4)]", className)}
      role="region"
      aria-label={typeof title === "string" ? title : undefined}
    >
      <CardHeader className={cn("pt-(--card-spacing)", sm ? "pb-1" : "pb-3")}>
        <CardTitle className={cn(sm ? "text-[0.8125rem] font-normal text-muted-foreground" : "text-sm font-semibold tracking-tight")} role="heading" aria-level={2}>
          {title}
        </CardTitle>
        {description && <CardDescription className="text-[0.8125rem] text-pretty">{description}</CardDescription>}
        {headerAction && <CardAction>{headerAction}</CardAction>}
      </CardHeader>

      <ScrollArea className="flex min-h-0 flex-1 flex-col" viewportClassName={cn("max-h-80", bodyClassName)}>
        <div className={cn("px-(--card-spacing)", sm ? "pb-4" : "pt-1 pb-4")}>{children}</div>
      </ScrollArea>

      {legend && <div className="px-(--card-spacing) pb-4">{legend}</div>}

      {/* Pie solo si tiene algo: uno vacío deja un separador colgando (Configuración, Alertas). */}
      {((to && linkLabel) || footerNote || actions) && (
        <CardFooter>
          {to && linkLabel && <CardLink to={to} label={linkLabel} />}
          {footerNote && <p className="min-w-0 text-xs text-muted-foreground text-pretty">{footerNote}</p>}
          {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
        </CardFooter>
      )}
    </Card>
  )
}

/** Navegación del pie: botón de tipo link con flecha. */
export function CardLink({ to, label }: { to: string; label: string }) {
  return (
    // En el teléfono el área de toque es más alta que el texto.
    <Button variant="link" size="sm" className="relative h-auto px-0 text-[0.8125rem] after:absolute after:inset-x-0 after:-inset-y-3 md:after:hidden" nativeButton={false} render={<Link to={to} />}>
      {label}
      <ArrowRight data-icon="inline-end" />
    </Button>
  )
}

export interface LegendItem {
  label: string
  /** Variable CSS o token: "var(--series-1)". */
  color: string
}

/** Leyenda: con 2 o más series siempre hay leyenda, así la identidad nunca depende solo del color. */
export function ChartLegend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground", className)}>
      {items.map(item => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <i className="inline-block size-2 shrink-0 rounded-[2px] bg-(--c)" style={{ "--c": item.color } as CSSProperties} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  )
}
