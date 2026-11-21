// Bandeja de alertas: lista agrupada (por vendedor o por producto) donde cada fila ya dice qué difiere,
// y el detalle de la elegida al lado (escritorio) o en una hoja (teléfono). Antes había que desplegar
// cada vendedor para ver qué producto y qué campo estaban mal.
import { ExternalLink, MessageCircle, TriangleAlert, User } from "lucide-react"
import { m } from "motion/react"
import { CURRENT_USER_ID } from "@/api"
import type { Alert, AlertField, Catalog, Seller, Settings, User as AppUser } from "@/api/types"
import { SellerAvatar, SellerDot } from "@/components/domain/seller-avatar"
import { Alert as Notice, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import labels from "@/data/labels.json"
import { formatLastRead, plural, timeAgo } from "@/lib/format"
import { unresolvedFields } from "@/lib/metrics"
import { listItem, staggerList } from "@/lib/motion"
import { cn } from "@/lib/utils"
import type { GroupData, GroupItem } from "./alert-group"
import { fill, groupOfField, labelOfField, type Status } from "./alert-utils"
import copy from "./copy.json"

const t = copy.inbox

/** Clave de una alerta en la URL (?alerta=vendedor~sku). */
export const selectionKey = (a: Pick<Alert, "sellerId" | "sku">) => `${a.sellerId}~${a.sku}`

/** Color de la franja según el tipo más grave entre los campos que se ven. */
const RAIL: Record<number, string> = { 1: "bg-delete", 2: "bg-warning", 3: "bg-edit" }

export function AlertList({ groups, sellers, catalog, settings, status, selected, onSelect, onNotify, onTestConnection }: {
  groups: GroupData[]
  sellers: Map<string, Seller>
  catalog: Catalog
  settings: Settings
  status: Status
  selected: string | null
  onSelect: (item: GroupItem) => void
  onNotify: (alerts: Alert[]) => void
  onTestConnection: (seller: Seller) => void
}) {
  const groupOf = groupOfField(catalog)
  const labelOf = labelOfField(catalog)
  const isOpen = status === "open"

  return (
    <div className="flex flex-col gap-4">
      {groups.map(group => {
        const seller = group.seller
        const offline = !!seller && seller.connection !== "ok"
        const n = group.items.length
        const alerts = group.items.map(i => i.alert)
        // Por producto: si el mismo campo difiere en todos, casi seguro es un solo problema (cambió la master).
        const common = !seller && n > 1 && isOpen
          ? [...new Set(group.items.flatMap(i => unresolvedFields(i.alert, settings).map(f => f.field)))].filter(id =>
              group.items.every(i => unresolvedFields(i.alert, settings).some(f => f.field === id)),
            )
          : []
        return (
          <section key={group.key} aria-label={seller ? seller.name : group.name} className="overflow-hidden rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3">
              {seller ? (
                <span className="flex min-w-0 flex-1 items-center gap-2.5">
                  <SellerAvatar seller={seller} className="size-7" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{seller.name}</span>
                    <span className="block text-xs text-muted-foreground">{plural(n, t.products[0], t.products[1])}</span>
                  </span>
                  {/* En el teléfono lo dice la franja de abajo; acá le dejaría sin lugar al nombre. */}
                  {offline && <Badge variant="error" className="max-sm:hidden"><TriangleAlert />{labels.connection.error}</Badge>}
                </span>
              ) : (
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{group.name} <span className="font-mono text-xs font-normal text-muted-foreground">{group.sku}</span></span>
                  <span className="block text-xs text-muted-foreground">{fill(n > 1 ? t.inSellers[1] : t.inSellers[0], { n })}</span>
                </span>
              )}
              {isOpen && (seller || n > 1) && (
                <Button variant="accept-soft" size="sm" onClick={() => onNotify(alerts)}>
                  <MessageCircle />
                  {seller ? (n === 1 ? t.notifyOne : fill(t.notifyMany, { n })) : fill(t.notifyAll, { n })}
                </Button>
              )}
            </header>

            {offline && seller && isOpen && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b bg-delete-soft/40 px-4 py-2.5 text-[0.8125rem] text-delete-ink">
                <span className="min-w-0 flex-1">{fill(t.offline, { when: formatLastRead(seller.minutesSinceRead) })}</span>
                <Button variant="outline" size="sm" onClick={() => onTestConnection(seller)}>{t.testConnection}</Button>
              </div>
            )}
            {common.length > 0 && (
              <p className="border-b bg-warning-soft/50 px-4 py-2.5 text-[0.8125rem] text-warning-ink">
                {fill(t.common, { fields: common.map(id => labelOf({ field: id } as AlertField)).join(" y "), n })}
              </p>
            )}

            <m.ul variants={staggerList} initial="hidden" animate="visible" className="divide-y">
              {group.items.map(item => {
                const { alert, fields } = item
                const key = selectionKey(alert)
                const active = key === selected
                const worst = Math.min(...fields.map(groupOf))
                const rowSeller = sellers.get(alert.sellerId)
                return (
                  <m.li key={key} variants={listItem}>
                    <button
                      type="button"
                      onClick={() => onSelect(item)}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "relative flex w-full items-start gap-3 py-3 pr-4 pl-5 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
                        active && "bg-muted/70 hover:bg-muted/70",
                      )}
                    >
                      <span aria-hidden="true" className={cn("absolute inset-y-2 left-2 w-1 rounded-full", isOpen ? RAIL[worst] : "bg-muted-foreground/30")} />
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="truncate text-sm font-medium">{seller ? alert.productName : rowSeller?.name}</span>
                          {seller && <span className="shrink-0 font-mono text-[0.6875rem] text-muted-foreground">{alert.sku}</span>}
                        </span>
                        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                          {!seller && rowSeller && <SellerDot seller={rowSeller} />}
                          <span className="truncate">{fields.map(labelOf).join(" · ")}</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
                        <span className="tabular-nums">{timeAgo(alert.detectedHoursAgo * 60)}</span>
                        <span className="flex items-center gap-1">
                          {alert.reopened && <Badge variant="warning" className="h-4 px-1.5 text-[0.625rem]">{t.reopened}</Badge>}
                          {alert.notified && <MessageCircle className="size-3.5 text-edit-ink" aria-label={t.notified} />}
                          {alert.claimedBy && <User className={cn("size-3.5", alert.claimedBy === CURRENT_USER_ID ? "text-edit-ink" : "")} aria-label={t.claimed} />}
                        </span>
                      </span>
                    </button>
                  </m.li>
                )
              })}
            </m.ul>
          </section>
        )
      })}
    </div>
  )
}

/** Encabezado del detalle: producto, vendedor y enlaces. El resto (campos y acciones) es AlertCard. */
export function AlertDetailHeader({ alert, seller }: { alert: Alert; seller: Seller }) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="text-base font-semibold tracking-tight text-balance">{alert.productName}</h2>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground">
        <span className="font-mono text-xs">{alert.sku}</span>
        <span aria-hidden="true">·</span>
        <SellerDot seller={seller} />
        <span className="text-foreground">{seller.name}</span>
        <Button variant="link" size="sm" className="h-auto px-0 text-[0.8125rem]" nativeButton={false} render={<a href={seller.adminUrl} target="_blank" rel="noopener noreferrer" />}>
          {t.openAdmin}
          <ExternalLink data-icon="inline-end" />
        </Button>
      </p>
    </div>
  )
}

/** Detalle vacío (nada elegido en escritorio). */
export function NoSelection() {
  return (
    <Notice className="border-dashed bg-transparent">
      <AlertTitle>{t.pickTitle}</AlertTitle>
      <AlertDescription>{t.pickBody}</AlertDescription>
    </Notice>
  )
}

export type { AppUser }
