import { ExternalLink, MessageCircle, User } from "lucide-react"
import { Link } from "react-router"
import { CURRENT_USER_ID } from "@/api"
import type { Alert, AlertField, Catalog, Seller, Settings, User as AppUser } from "@/api/types"
import { SellerDot } from "@/components/domain/seller-avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { fill, formatLastRead, timeAgo } from "@/lib/format"
import { cn } from "@/lib/utils"
import { groupOfField, labelOfField, productUrl } from "./alert-utils"
import copy from "./copy.json"
import { FieldRow } from "./field-row"

const t = copy.card

/** Una alerta: un producto de un vendedor con sus campos distintos. En la vista por producto el título es el vendedor. */
export function AlertCard({ alert, seller, fields, settings, catalog, users, byProduct, showActions, hideTitle = false, onSilence, onRestore, onNotify, onClaim }: {
  alert: Alert
  seller: Seller
  /** Campos que corresponden a la vista (según estado y tipo). */
  fields: AlertField[]
  settings: Settings
  catalog: Catalog
  users: AppUser[]
  byProduct: boolean
  /** Corregir, avisar y tomar solo en las abiertas. */
  showActions: boolean
  /** En el detalle de la bandeja el título ya está arriba: solo badges, campos y acciones. */
  hideTitle?: boolean
  onSilence: (field: AlertField, kind: "ignore" | "snooze") => void
  onRestore: (field: AlertField) => void
  onNotify: () => void
  onClaim: () => void
}) {
  const groupOf = groupOfField(catalog)
  const labelOf = labelOfField(catalog)
  const userName = (id: string) => users.find(u => u.id === id)?.name ?? id
  const mine = alert.claimedBy === CURRENT_USER_ID
  const offline = seller.connection !== "ok"

  return (
    <article className="overflow-hidden rounded-lg border bg-background/50">
      <header className="flex flex-col gap-1.5 px-3 pt-3 pb-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <h3 className={cn("min-w-0 text-sm font-medium", hideTitle && "sr-only")}>
            {byProduct ? (
              <Button variant="link" size="sm" className="h-auto gap-2 px-0 text-sm font-medium text-foreground" nativeButton={false} render={<Link to={`/vendedores/${seller.id}/catalogo`} />}>
                <SellerDot seller={seller} />
                {seller.name}
              </Button>
            ) : (
              <>
                {alert.productName} <span className="ml-1 font-mono text-xs font-normal text-muted-foreground">{alert.sku}</span>
              </>
            )}
          </h3>
          {alert.reopened && (
            <Tooltip>
              <TooltipTrigger render={<Badge variant="warning" />}>{t.reopened}</TooltipTrigger>
              <TooltipContent>{t.reopenedTip}</TooltipContent>
            </Tooltip>
          )}
          {alert.notified && (
            <Badge variant="info">
              <MessageCircle />
              {fill(t.notified, { when: timeAgo(alert.notified.minutesAgo), who: userName(alert.notified.by) })}
            </Badge>
          )}
          {alert.claimedBy && (
            <Badge variant="neutral">
              <User />
              {mine ? t.claimedByYou : fill(t.claimedBy, { who: userName(alert.claimedBy) })}
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {fill(t.detected, { when: timeAgo(alert.detectedHoursAgo * 60) })}
          {byProduct && offline && (
            <>
              {" · "}
              <span className="text-delete-ink">{fill(t.offlineData, { when: formatLastRead(seller.minutesSinceRead) })}</span>
            </>
          )}
        </p>
      </header>

      <div className="border-t">
        <div className="hidden grid-cols-[9.5rem_minmax(0,1fr)_minmax(0,1fr)_auto] gap-x-4 border-b bg-muted/40 px-3 py-1.5 text-xs font-medium text-muted-foreground sm:grid">
          <span>{copy.fields.field}</span>
          <span>{copy.fields.master}</span>
          <span>{copy.fields.seller}</span>
          <span className="w-28" aria-hidden="true" />
        </div>
        <div className="divide-y">
          {fields.map(f => (
            <FieldRow
              key={f.field}
              field={f}
              label={labelOf(f)}
              group={groupOf(f)}
              snoozeDays={settings.snoozeDays}
              onSilence={kind => onSilence(f, kind)}
              onRestore={() => onRestore(f)}
            />
          ))}
        </div>
      </div>

      {showActions && (
        <footer className={cn("flex flex-wrap items-center gap-1.5 border-t px-2 py-2")}>
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={productUrl(seller, alert.sku)} target="_blank" rel="noopener noreferrer" />}>
            {t.fix}
            <ExternalLink data-icon="inline-end" />
          </Button>
          <Button variant="accept-soft" size="sm" onClick={onNotify}>
            <MessageCircle />
            {alert.notified ? t.notifyAgain : t.notify}
          </Button>
          <Button variant="edit-soft" size="sm" className="ml-auto" onClick={onClaim}>
            <User />
            {mine ? t.release : alert.claimedBy ? t.takeOver : t.claim}
          </Button>
        </footer>
      )}
    </article>
  )
}
