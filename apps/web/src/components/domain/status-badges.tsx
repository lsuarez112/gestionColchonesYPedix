import { Ban, CircleCheck, Clock, Hourglass, PackageCheck, TriangleAlert, Truck } from "lucide-react"
import type { DocumentStatus, Order, OrderStatus, Seller, Settings } from "@/api/types"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import labels from "@/data/labels.json"
import { formatLastRead, formatShortDate, formatSince, plural } from "@/lib/format"
import { isOverdue, waitMinutes } from "@/lib/metrics"
import { cn } from "@/lib/utils"

const Dot = ({ className }: { className?: string }) => <span className={cn("size-1.5 rounded-full", className)} aria-hidden="true" />

export function ConnectionBadge({ seller }: { seller: Seller }) {
  if (seller.connection === "ok")
    return <Badge variant="outline"><Dot className="bg-accept" />{labels.connection.ok}</Badge>
  return <Badge variant="error"><TriangleAlert />{labels.connection.error}</Badge>
}

export function CatalogBadge({ outOfSync }: { outOfSync: number }) {
  if (!outOfSync) return <Badge variant="outline"><Dot className="bg-accept" />Catálogo al día</Badge>
  return <Badge variant="warning">{plural(outOfSync, "desincronizado", "desincronizados")}</Badge>
}

const ORDER_STATUS = {
  pending: { variant: "warning", icon: Hourglass },
  confirmed: { variant: "progress", icon: CircleCheck },
  dispatched: { variant: "info", icon: Truck },
  delivered: { variant: "success", icon: PackageCheck },
  cancelled: { variant: "error", icon: Ban },
} as const satisfies Record<OrderStatus, unknown>

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { variant, icon: Icon } = ORDER_STATUS[status]
  return <Badge variant={variant}><Icon />{labels.orderStatus[status]}</Badge>
}

const DOCUMENT_DOT: Record<DocumentStatus, string> = { pending: "bg-warning", in_transit: "bg-edit", done: "bg-accept", cancelled: "" }

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  if (status === "cancelled") return <Badge variant="neutral">{labels.documentStatus.cancelled}</Badge>
  return <Badge variant="outline"><Dot className={DOCUMENT_DOT[status]} />{labels.documentStatus[status]}</Badge>
}

/** Cuánto espera confirmación un pedido. En rojo cuando pasó el umbral de la configuración. */
/** Cuánto lleva esperando confirmación ("7 días"); en rojo si pasó el límite. `label` lo antepone donde no hay título de columna. */
export function WaitChip({ order, settings, label }: { order: Order; settings: Settings; label?: string }) {
  const late = isOverdue(order, settings)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge variant={late ? "error" : "neutral"} className="tabular-nums" />
        }
      >
        <Clock />
        {label && `${label} `}{formatSince(waitMinutes(order))}
      </TooltipTrigger>
      <TooltipContent>
        Espera confirmación desde {formatShortDate(order.createdAt).toLowerCase()}
        {late && <><br />Pasó el límite de {settings.waitThresholdHours} h</>}
      </TooltipContent>
    </Tooltip>
  )
}

/** Un dato que no se pudo leer se muestra como guion, nunca como cero (critica.md §1.2). */
export function MissingValue({ seller }: { seller: Seller }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="cursor-help text-muted-foreground" />}>—</TooltipTrigger>
      <TooltipContent>Sin datos desde {formatLastRead(seller.minutesSinceRead)}</TooltipContent>
    </Tooltip>
  )
}
