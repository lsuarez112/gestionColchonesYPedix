/**
 * Botón que crece hasta convertirse en el panel que abre, y vuelve a achicarse en el botón al cerrar.
 * Adaptado de KokonutUI "Morph Popover" (MIT, @dorianbaffier):
 * - Montado sobre el Popover de Base UI: foco, Esc, click afuera y portal (no lo recorta una tabla ni una
 *   tarjeta con scroll), y se da vuelta solo si abajo no entra.
 * - El panel se apoya encima del botón (desplazamiento negativo del alto del disparador) y su recorte
 *   arranca con el rectángulo del botón: parece que el botón se estira. La animación vive en CSS
 *   (`.morph-popup`, index.css) con los estados de entrada y salida de Base UI.
 * - Para formularios cortos: nota de un pedido, frecuencia de actualización.
 */
import { Popover } from "@base-ui/react/popover"
import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export interface MorphPopoverProps {
  /** Contenido del botón. */
  trigger: ReactNode
  triggerClassName?: string
  /** Nombre accesible del botón (si solo tiene icono o el texto no alcanza). */
  triggerLabel?: string
  /** Título del panel: queda donde estaba el rótulo del botón. */
  title: ReactNode
  icon?: ReactNode
  children: ReactNode
  /** Lado hacia el que crece (si no entra, Base UI lo da vuelta). */
  side?: "bottom" | "top"
  /** Esquina fija: la del botón. */
  align?: "start" | "end"
  /** En px, o una medida CSS (`var(--anchor-width)` es el ancho del botón). */
  width?: number | string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
}

export function MorphPopover({
  trigger,
  triggerClassName,
  triggerLabel,
  title,
  icon,
  children,
  side = "bottom",
  align = "start",
  width = 320,
  open,
  onOpenChange,
  className,
}: MorphPopoverProps) {
  return (
    <Popover.Root open={open} onOpenChange={next => onOpenChange?.(next)}>
      <Popover.Trigger aria-label={triggerLabel} className={triggerClassName}>
        {trigger}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side={side}
          align={align}
          // Encima del botón: el panel nace de su rectángulo.
          sideOffset={({ anchor }) => -anchor.height}
          collisionPadding={8}
          className="z-50 [filter:drop-shadow(0_12px_24px_oklch(0_0_0/0.12))_drop-shadow(0_2px_4px_oklch(0_0_0/0.06))] dark:[filter:drop-shadow(0_12px_28px_oklch(0_0_0/0.5))]"
        >
          <Popover.Popup
            className={cn("morph-popup max-w-[calc(100vw-1rem)] rounded-xl bg-popover text-popover-foreground ring-1 ring-foreground/10 ring-inset outline-none", className)}
            style={{ width }}
          >
            <div className="morph-popup-body">
              <Popover.Title className="flex items-center gap-2 px-3.5 pt-3 pb-1 text-sm font-medium">
                {icon && <span className="text-muted-foreground [&_svg]:size-4">{icon}</span>}
                {title}
              </Popover.Title>
              {children}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

export const MorphPopoverClose = Popover.Close
