import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** Encabezado de página: título, una línea de contexto y acciones a la derecha. */
export function PageHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div data-tour="page" className={cn("mb-6 flex flex-wrap items-end gap-x-4 gap-y-3", className)}>
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-semibold tracking-tight text-balance">{title}</h1>
        {description && <p className="mt-1 text-[0.8125rem] text-muted-foreground text-pretty">{description}</p>}
      </div>
      {actions && <div data-tour="actions" className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Bloque con título dentro de una página. */
export function Section({ title, description, actions, children, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("mt-10 flex flex-col gap-4 first:mt-0", className)}>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {description && <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}
