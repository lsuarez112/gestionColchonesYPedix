import type { ReactNode } from "react"
import { ChevronRight, Plus } from "lucide-react"
import { ContentCard } from "@/components/domain/content-card"
import { Button } from "@/components/ui/button"
import { fill } from "@/lib/format"
import { cn } from "@/lib/utils"
import copy from "./copy.json"

/** Tarjeta con una lista y, si se puede, el botón de agregar. */
export function ListCard({ title, description, add, children }: {
  title: string
  description?: string
  add?: { label: string; onClick: () => void }
  children: ReactNode
}) {
  return (
    <ContentCard title={title} description={description} bodyClassName="max-h-none">
      {children}
      {add && (
        <Button variant="primary" className="mt-3 w-full max-md:h-11 sm:w-auto" onClick={add.onClick}>
          <Plus data-icon="inline-start" />
          {add.label}
        </Button>
      )}
    </ContentCard>
  )
}

interface ItemRowProps {
  leading: ReactNode
  name: string
  badge?: ReactNode
  detail: ReactNode
  /** Tocar la fila abre la edición. Sin `onEdit`, es solo lectura. */
  onEdit?: () => void
  /** Botones a la derecha (abajo, en el teléfono). */
  actions?: ReactNode
}

export function ItemRow({ leading, name, badge, detail, onEdit, actions }: ItemRowProps) {
  const row = "flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2.5 text-left"
  const content = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className="truncate">{name}</span>
          {badge}
        </span>
        <span className="block text-[0.8125rem] break-words text-muted-foreground">{detail}</span>
      </span>
    </>
  )
  return (
    <li className="flex flex-col sm:flex-row sm:items-center sm:gap-3">
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          title={fill(copy.edit, { name })}
          className={cn(row, "-mx-2 rounded-lg px-2 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50")}
        >
          {content}
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      ) : (
        <div className={row}>{content}</div>
      )}
      {actions && <div className="flex gap-2 pb-3 *:flex-1 max-sm:*:h-11 sm:pb-0 sm:*:flex-none">{actions}</div>}
    </li>
  )
}
