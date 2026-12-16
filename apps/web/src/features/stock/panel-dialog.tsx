import { useState, type ReactNode } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import copy from "./copy.json"

/** Detalle o formulario corto: modal centrado que en el teléfono sube desde abajo. `children` null = cerrado. */
export function PanelDialog({ children, onClose, onClosed, wide }: { children: ReactNode; /** Para contenido en dos columnas. */ wide?: boolean; onClose: () => void; /** Terminó la animación de cierre. */ onClosed?: () => void }) {
  // Se conserva lo último que se mostró, y su ancho, para que no cambie durante la animación de cierre.
  const [last, setLast] = useState({ children, wide })
  if (children && (last.children !== children || last.wide !== wide)) setLast({ children, wide })

  return (
    <Dialog open={!!children} onOpenChange={open => { if (!open) onClose() }} onOpenChangeComplete={open => { if (!open) onClosed?.() }}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "flex max-h-[min(92dvh,48rem)] flex-col gap-0 overflow-hidden p-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none sm:max-w-xl",
          (children ? wide : last.wide) && "md:max-w-3xl",
        )}
      >
        {children || last.children}
      </DialogContent>
    </Dialog>
  )
}

export function PanelHeader({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return (
    <header className="relative flex flex-col gap-1 border-b py-4 pr-16 pl-5">
      <DialogTitle className="text-lg leading-snug font-semibold text-balance">{title}</DialogTitle>
      {description && <DialogDescription className="text-[0.8125rem]">{description}</DialogDescription>}
      <DialogClose render={<Button variant="ghost" size="icon" className="absolute top-2 right-2 size-11" aria-label={copy.close} />}>
        <X />
      </DialogClose>
    </header>
  )
}

export function PanelBody({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-5 py-4 text-sm">{children}</div>
}

/** Acciones al alcance del pulgar: en el teléfono se reparten el ancho. */
export function PanelFooter({ note, error = "", children }: { note?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <footer className="pb-safe flex flex-col gap-3 border-t px-4 pt-3 text-sm sm:pb-3">
      {note && <div className="px-1 text-[0.8125rem] text-muted-foreground">{note}</div>}
      <FormError>{error}</FormError>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end [&>button]:h-11 [&>button]:grow sm:[&>button]:h-9 sm:[&>button]:grow-0">{children}</div>
    </footer>
  )
}

/** Lo que salió mal, al lado de las acciones: los avisos flotantes quedan detrás de un diálogo. */
export function FormError({ children }: { children: string }) {
  return <p role="alert" className="rounded-lg bg-delete-soft px-3 py-2 text-sm text-delete-ink empty:hidden">{children}</p>
}

export function PanelBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}
