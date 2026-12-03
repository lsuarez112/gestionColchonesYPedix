/**
 * Estado vacío. El dibujo está adaptado de KokonutUI Empty State
 * (@kokonutui, MIT, https://kokonutui.com): dos tarjetas en blanco en abanico detrás de una
 * punteada. Al pasar el mouse (o el foco) por la acción principal, la de adelante sube y las
 * de atrás se abren. Colores con tokens; sin la lista de proyectos del original.
 */
import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { m } from "motion/react"
import type { LucideIcon } from "lucide-react"
import { Inbox } from "lucide-react"
import { Button } from "@/components/ui/button"
import { reveal, revealGroup, springs } from "@/lib/motion"
import { cn } from "@/lib/utils"

export interface EmptyAction {
  label: string
  icon?: LucideIcon
  /** Actuar: se muestra como botón. */
  onClick?: () => void
  /** Navegar: se muestra como botón de tipo link. */
  to?: string
}

type Tone = "neutral" | "success" | "warning"

const TILE: Record<Tone, string> = {
  neutral: "bg-primary text-primary-foreground",
  success: "bg-accept text-accept-foreground",
  warning: "bg-warning text-warning-foreground",
}

interface EmptyStateProps {
  title: string
  description?: ReactNode
  /** Icono de la tarjeta del dibujo. */
  icon?: LucideIcon
  /** success para "todo en orden"; warning para "no se pudo leer". */
  tone?: Tone
  action?: EmptyAction
  secondaryAction?: EmptyAction
  /** sm: dentro de una tarjeta o una tabla. */
  size?: "default" | "sm"
  className?: string
}

export function EmptyState({ title, description, icon = Inbox, tone = "neutral", action, secondaryAction, size = "default", className }: EmptyStateProps) {
  const [primed, setPrimed] = useState(false)
  const sm = size === "sm"
  // Sin acciones, el dibujo reacciona al pasar por todo el bloque.
  const hoverSelf = !action
  const prime = {
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && setPrimed(true),
    onPointerLeave: () => setPrimed(false),
    onFocus: () => setPrimed(true),
    onBlur: () => setPrimed(false),
  }

  return (
    <div
      className={cn("flex w-full flex-col items-center justify-center text-center", sm ? "gap-4 px-4 py-6" : "gap-6 px-6 py-12", className)}
      {...(hoverSelf ? { onPointerEnter: prime.onPointerEnter, onPointerLeave: prime.onPointerLeave } : {})}
    >
      <Drawing icon={icon} tone={tone} primed={primed} small={sm} />
      <m.div variants={revealGroup} initial="hidden" animate="visible" className="flex flex-col items-center">
        <m.p variants={reveal} className={cn("font-semibold tracking-tight text-balance", sm ? "text-sm" : "text-[1.0625rem]")}>
          {title}
        </m.p>
        {description && (
          <m.p variants={reveal} className={cn("mt-1 max-w-xs text-muted-foreground text-pretty", sm ? "text-[0.8125rem]" : "text-sm")}>
            {description}
          </m.p>
        )}
        {(action || secondaryAction) && (
          <m.div variants={reveal} className={cn("flex flex-wrap items-center justify-center gap-2", sm ? "mt-3" : "mt-5")}>
            {action && <ActionButton action={action} primary small={sm} {...prime} />}
            {secondaryAction && <ActionButton action={secondaryAction} small={sm} />}
          </m.div>
        )}
      </m.div>
    </div>
  )
}

function ActionButton({ action, primary, small, ...handlers }: { action: EmptyAction; primary?: boolean; small?: boolean } & React.HTMLAttributes<HTMLElement>) {
  const Icon = action.icon
  const content = (
    <>
      {Icon && <Icon data-icon="inline-start" />}
      {action.label}
    </>
  )
  if (action.to) {
    return (
      <Button variant="link" size={small ? "sm" : "default"} className="max-md:h-11" nativeButton={false} render={<Link to={action.to} />} {...handlers}>
        {content}
      </Button>
    )
  }
  return (
    <Button variant={primary ? "primary" : "outline"} size={small ? "sm" : "default"} className="max-md:h-11" onClick={action.onClick} {...handlers}>
      {content}
    </Button>
  )
}

/** Dos tarjetas en blanco abiertas en abanico detrás de la que se va a llenar. */
function Drawing({ icon: Icon, tone, primed, small }: { icon: LucideIcon; tone: Tone; primed: boolean; small: boolean }) {
  const spread = primed ? 1.35 : 1
  return (
    <div className={cn("relative h-[92px] w-[150px] shrink-0", small && "-my-1.5 scale-[0.82]")} aria-hidden="true">
      {[-1, 1].map(side => (
        <m.div
          key={side}
          className="absolute inset-x-4 top-2 h-[76px] rounded-2xl border bg-muted"
          initial={{ rotate: 0, x: 0, y: 0 }}
          animate={{ rotate: side * 7.5 * spread, x: side * 22 * spread, y: 6 }}
          transition={springs.morph}
        />
      ))}
      <m.div
        className="absolute inset-x-4 top-0 flex h-[80px] flex-col justify-between rounded-2xl border border-dashed border-foreground/20 bg-card p-3 shadow-[0_8px_24px_-12px_oklch(0_0_0/0.25)]"
        animate={{ y: primed ? -5 : 0 }}
        transition={springs.morph}
      >
        <span className={cn("flex size-7 items-center justify-center rounded-lg", TILE[tone])}>
          <Icon className="size-4" />
        </span>
        <span className="flex flex-col gap-1.5">
          <span className="h-1.5 w-14 rounded-full bg-muted-foreground/25" />
          <span className="h-1.5 w-9 rounded-full bg-muted-foreground/15" />
        </span>
      </m.div>
    </div>
  )
}
