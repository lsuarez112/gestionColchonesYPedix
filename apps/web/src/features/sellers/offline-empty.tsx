import { WifiOff } from "lucide-react"
import type { Seller } from "@/api/types"
import { EmptyState } from "@/components/domain/empty-state"
import labels from "@/data/labels.json"
import { formatLastRead } from "@/lib/format"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { fill } from "./sellers-data"

/** Estado vacío de una tarjeta o tabla cuyos datos no se pudieron leer porque la tienda no tiene conexión. */
export function OfflineEmpty({ seller }: { seller: Seller }) {
  const t = copy.offlineEmpty
  const when = formatLastRead(seller.minutesSinceRead)
  return (
    <EmptyState
      size="sm"
      tone="warning"
      icon={WifiOff}
      title={t.title}
      description={fill(t.description, { when })}
      action={{
        label: t.test,
        onClick: () => toast.error(fill(copy.detail.offline.testResult, { name: seller.name, reason: labels.offlineReason })),
      }}
    />
  )
}
