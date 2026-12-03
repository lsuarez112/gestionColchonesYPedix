import { Clock, TriangleAlert } from "lucide-react"
import type { DocumentStatus, Order, OrderStatus, Seller, Settings } from "@/api/types"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import labels from "@/data/labels.json"
import { formatDuration, formatLastRead, formatShortDate, plural } from "@/lib/format"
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

const STATUS_DOT: Record<OrderStatus, string> = {
  pending: "bg-warning",
  confirmed: "bg-muted-foreground",
  dispatched: "bg-edit",
  delivered: "bg-accept",
  cancelled: "",
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  if (status === "cancelled") return <Badge variant="neutral">{labels.orderStatus.cancelled}</Badge>
  return <Badge variant="outline"><Dot className={STATUS_DOT[status]} />{labels.orderStatus[status]}</Badge>
}

const DOCUMENT_DOT: Record<DocumentStatus, string> = { pending: "bg-warning", in_transit: "bg-edit", done: "bg-accept", cancelled: "" }

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  if (status === "cancelled") return <Badge variant="neutral">{labels.documentStatus.cancelled}</Badge>
  return <Badge variant="outline"><Dot className={DOCUMENT_DOT[status]} />{labels.documentStatus[status]}</Badge>
}

/** Cuánto espera confirmación un pedido. En rojo cuando pasó el umbral de la configuración. */
export function WaitChip({ order, settings }: { order: Order; settings: Settings }) {
  const late = isOverdue(order, settings)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge variant={late ? "error" : "neutral"} className="tabular-nums" />
        }
      >
        <Clock />
        {formatDuration(waitMinutes(order))}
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
