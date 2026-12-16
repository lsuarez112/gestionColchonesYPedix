import { type ReactElement, useRef, useState } from "react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/**
 * Un renglón: si no entra termina en "…" y el texto entero sale en un tooltip (solo si quedó cortado).
 * Con el dedo no hay tooltip: ahí el texto baja de renglón y se lee completo.
 */
export function TruncatedText({ text, render = <span />, className }: {
  text: string
  /** El elemento que lo muestra, p. ej. un enlace. */
  render?: ReactElement
  className?: string
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  return (
    <Tooltip open={open} onOpenChange={next => setOpen(next && !!ref.current && ref.current.scrollWidth > ref.current.clientWidth)}>
      <TooltipTrigger ref={ref} render={render} className={cn("block max-w-full wrap-anywhere pointer-fine:truncate", className)}>{text}</TooltipTrigger>
      <TooltipContent className="wrap-anywhere">{text}</TooltipContent>
    </Tooltip>
  )
}
