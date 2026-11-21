import { useOrders } from "@/lib/order-edits"
import { type ReactNode } from "react"
import { getAccount, getSellers, useData } from "@/api"
import type { OrderStatus } from "@/api/types"
import { Section } from "@/components/domain/page-header"
import { SellerAvatar, SellerName } from "@/components/domain/seller-avatar"
import { CatalogBadge, ConnectionBadge, MissingValue, OrderStatusBadge, WaitChip } from "@/components/domain/status-badges"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { isOverdue, pendingOrders } from "@/lib/metrics"
import copy from "./copy.json"

const STATUSES: OrderStatus[] = ["pending", "confirmed", "delivered", "cancelled"]
const VARIANTS = ["default", "secondary", "outline", "success", "warning", "error", "info", "neutral"] as const

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">{children}</div>
    </div>
  )
}

export function BadgesSection() {
  const b = copy.badges
  const sellers = useData(getSellers)
  const orders = useOrders()
  const { settings } = useData(getAccount)
  const pending = pendingOrders(orders)
  const oldest = pending[0]
  const overdue = pending.find(o => isOverdue(o, settings))
  const normal = pending.findLast(o => !isOverdue(o, settings)) ?? pending.at(-1)
  const offline = sellers.find(s => s.connection !== "ok") ?? sellers[0]
  const online = sellers.find(s => s.connection === "ok") ?? sellers[0]

  return (
    <Section title={b.title} description={b.description}>
      <Card className="gap-6 p-5">
        <Group title={b.variants}>
          {VARIANTS.map(v => (
            <Badge key={v} variant={v}>{b.variantLabels[v]}</Badge>
          ))}
        </Group>
        <Group title={b.connection}>
          <ConnectionBadge seller={online} />
          <ConnectionBadge seller={offline} />
        </Group>
        <Group title={b.catalog}>
          <CatalogBadge outOfSync={0} />
          <CatalogBadge outOfSync={1} />
          <CatalogBadge outOfSync={3} />
        </Group>
        <Group title={b.orderStatus}>
          {STATUSES.map(s => <OrderStatusBadge key={s} status={s} />)}
        </Group>
        <Group title={b.wait}>
          {normal && (
            <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              {b.waitNormal}
              <WaitChip order={normal} settings={settings} />
            </span>
          )}
          {(overdue ?? oldest) && (
            <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              {b.waitOverdue}
              <WaitChip
                order={overdue ?? oldest}
                settings={settings}
              />
            </span>
          )}
        </Group>
        <Group title={b.missing} hint={b.missingHint}>
          <span className="inline-flex items-center gap-2 text-sm tabular-nums">
            <MissingValue seller={offline} />
          </span>
        </Group>
        <Group title={b.sellers}>
          <div className="grid w-full gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {sellers.slice(0, 4).map(s => (
              <div key={s.id} className="flex min-w-0 items-center gap-3 rounded-lg bg-muted/50 p-1.5">
                <SellerAvatar seller={s} />
                <SellerName seller={s} className="text-sm" />
              </div>
            ))}
          </div>
        </Group>
      </Card>
    </Section>
  )
}
