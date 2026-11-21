import { useState } from "react"
import { Link } from "react-router"
import { m } from "motion/react"
import { ChartPie, ChevronRight, CircleCheck } from "lucide-react"
import { CURRENT_USER_ID } from "@/api"
import type { Catalog, FieldGroup, Order, Seller, Settings } from "@/api/types"
import { PieCenter } from "@/components/charts/pie-center"
import { PieChart } from "@/components/charts/pie-chart"
import { PieTicks } from "@/components/charts/pie-ticks"
import { BarList, type BarListItem } from "@/components/domain/bar-list"
import { ChartLegend, ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { SellerDot, SellerName, sellerColor } from "@/components/domain/seller-avatar"
import { WaitChip } from "@/components/domain/status-badges"
import { Badge } from "@/components/ui/badge"
import { formatCurrency, formatLastRead, plural, timeAgo } from "@/lib/format"
import { getStats } from "@/lib/metrics"
import { listItem, staggerList } from "@/lib/motion"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { fill, type ProductGroup, alertsBySeller } from "./today-data"

const rowClass = "flex w-full items-center gap-3 rounded-lg px-2 py-2 -mx-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"

/** "Todo en orden" dentro de una tarjeta: estado vacío chico, en tono de éxito. */
function AllClear({ title }: { title: string }) {
  return <EmptyState size="sm" tone="success" icon={CircleCheck} title={title} />
}

/* ---------- Ventas de hoy por tienda ---------- */
/**
 * Dona con la parte de cada tienda en lo vendido hoy (el centro da el porcentaje de la que se señala) y, al
 * lado, la lista con el importe: los números no dependen de leer el gráfico, y pasar por una fila resalta su
 * porción. Las tiendas sin conexión quedan en la lista, fuera de la dona (lo de hoy no se conoce).
 */
export function StoreShareCard({ sellers, orders, className }: { sellers: Seller[]; orders: Order[]; className?: string }) {
  const t = copy.byStore
  const [hovered, setHovered] = useState<number | null>(null)
  const rows = sellers
    .map(seller => ({ seller, stats: getStats(orders, seller.id, "today"), online: seller.connection === "ok" }))
    .sort((a, b) => Number(b.online) - Number(a.online) || b.stats.sales - a.stats.sales)
  const sliced = rows.filter(r => r.online && r.stats.sales > 0)
  const total = sliced.reduce((n, r) => n + r.stats.sales, 0)
  const data = sliced.map(r => ({ label: r.seller.name, value: r.stats.sales, color: sellerColor(r.seller) }))
  const share = (sales: number) => `${Math.round((sales / total) * 100)} %`

  return (
    <ContentCard title={t.title} description={t.description} to="/vendedores" linkLabel={t.link} className={className} bodyClassName="max-h-none">
      {total === 0 ? (
        <EmptyState size="sm" icon={ChartPie} title={t.empty} description={t.emptyDescription} />
      ) : (
        // Lado a lado solo si la tarjeta tiene lugar para los nombres enteros; si no, la dona arriba.
        <div className="@container">
        <div className="flex flex-col items-center gap-5 @lg:flex-row">
          <div className="w-full max-w-60 shrink-0" aria-hidden="true">
            <PieChart data={data} innerRadius={78} hoveredIndex={hovered} onHoverChange={setHovered}>
              <PieTicks hoverEffect="tick" />
              <PieCenter defaultLabel={t.center} valueDisplay="percent" />
            </PieChart>
          </div>
          <ul className="flex w-full min-w-0 flex-1 flex-col gap-0.5">
            {rows.map(({ seller, stats, online }) => {
              const index = sliced.findIndex(r => r.seller.id === seller.id)
              const amount = formatCurrency(stats.sales)
              const highlight = index >= 0 ? () => setHovered(index) : undefined
              return (
                <li key={seller.id}>
                  <Link
                    to={`/pedidos?periodo=today&vendedor=${seller.id}`}
                    aria-label={online ? fill(t.rowLabel, { name: seller.name, amount, share: index >= 0 ? share(stats.sales) : "0 %" }) : undefined}
                    title={online ? fill(t.tooltip, { orders: plural(stats.orders, t.orders[0], t.orders[1]), pending: stats.pending, read: timeAgo(seller.minutesSinceRead) }) : undefined}
                    onPointerEnter={highlight}
                    onPointerLeave={() => setHovered(null)}
                    onFocus={highlight}
                    onBlur={() => setHovered(null)}
                    className={cn(rowClass, hovered !== null && hovered === index && "bg-muted/60")}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                      <SellerDot seller={seller} />
                      <span className="truncate">{seller.name}</span>
                    </span>
                    {online ? (
                      <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                        <span className="text-sm font-medium">{amount}</span>
                        <span className="w-10 text-right text-xs text-muted-foreground">{index >= 0 ? share(stats.sales) : "0 %"}</span>
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-delete-ink">{fill(t.noData, { when: formatLastRead(seller.minutesSinceRead) })}</span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
        </div>
      )}
    </ContentCard>
  )
}

/* ---------- Los que más esperan ---------- */
export function OldestOrdersCard({ pending, sellers, settings, userNames, className }: { pending: Order[]; sellers: Map<string, Seller>; settings: Settings; userNames: Map<string, string>; className?: string }) {
  const t = copy.oldest
  const top = pending.slice(0, 5)
  return (
    <ContentCard
      title={t.title}
      to={pending.length ? "/pedidos?estado=pending&orden=espera" : "/pedidos"}
      linkLabel={pending.length ? fill(t.link, { count: pending.length }) : t.linkNone}
      className={className}
    >
      {top.length ? (
        <m.ul variants={staggerList} initial="hidden" animate="visible" className="flex flex-col gap-0.5">
          {top.map(order => {
            const seller = sellers.get(order.sellerId)
            if (!seller) return null
            const notes = [
              order.claimedBy && (order.claimedBy === CURRENT_USER_ID ? t.claimedByMe : fill(t.claimedByOther, { name: userNames.get(order.claimedBy) ?? order.claimedBy })),
              seller.connection !== "ok" && fill(t.staleData, { when: formatLastRead(seller.minutesSinceRead) }),
            ].filter(Boolean)
            return (
              <m.li key={order.number} variants={listItem}>
                <Link to={`/pedidos?pedido=${encodeURIComponent(order.number)}`} className={rowClass}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">
                      <span className="font-mono text-[0.8125rem] text-muted-foreground">{order.number}</span> {order.customerName}
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <SellerDot seller={seller} />
                      <span className="truncate">{[seller.name, ...notes].join(" · ")}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <WaitChip order={order} settings={settings} />
                    <span className="text-xs tabular-nums text-muted-foreground">{formatCurrency(order.total)}</span>
                  </span>
                </Link>
              </m.li>
            )
          })}
        </m.ul>
      ) : (
        <AllClear title={t.empty} />
      )}
    </ContentCard>
  )
}

/* ---------- Alertas abiertas por vendedor ---------- */
// Rampa secuencial de un solo tono (advertencia): más intenso = más grave. Se mezcla en oklab:
// en oklch el blanco (tono 0) arrastra el tono hacia el rosa.
const GROUP_COLOR: Record<FieldGroup, string> = {
  1: "var(--warning)",
  2: "color-mix(in oklab, var(--warning) 58%, var(--card))",
  3: "color-mix(in oklab, var(--warning) 30%, var(--card))",
}

export function AlertsBySellerCard({ data, catalog, className }: { data: ReturnType<typeof alertsBySeller>; catalog: Catalog; className?: string }) {
  const t = copy.alertsBySeller
  const groups = [1, 2, 3] as FieldGroup[]
  const items: BarListItem[] = data.map(({ seller, total, byGroup }) => ({
    id: seller.id,
    label: <SellerName seller={seller} />,
    note: seller.connection !== "ok" ? t.offline : undefined,
    value: plural(total, t.products[0], t.products[1]),
    segments: groups.map(g => ({ value: byGroup[g], color: GROUP_COLOR[g], label: catalog.groups[g] })),
    to: `/alertas?vendedor=${seller.id}`,
  }))
  return (
    <ContentCard
      title={t.title}
      description={t.description}
      to="/alertas"
      linkLabel={t.link}
      className={className}
      legend={data.length > 0 && <ChartLegend items={groups.map(g => ({ label: catalog.groups[g], color: GROUP_COLOR[g] }))} />}
    >
      {items.length ? <BarList items={items} /> : <AllClear title={t.empty} />}
    </ContentCard>
  )
}

/* ---------- Precio y stock desalineados ---------- */
export function PricesCard({ groups, openCount, className }: { groups: ProductGroup[]; openCount: number; className?: string }) {
  const t = copy.prices
  return (
    <ContentCard
      title={t.title}
      description={t.description}
      to="/alertas"
      linkLabel={openCount ? fill(t.link, { count: openCount }) : t.linkNone}
      className={className}
    >
      {groups.length ? (
        <m.ul variants={staggerList} initial="hidden" animate="visible" className="grid gap-x-6 gap-y-0.5 md:grid-cols-2">
          {groups.map(group => (
            <m.li key={group.sku} variants={listItem}>
              <Link to={`/alertas?sku=${encodeURIComponent(group.sku)}`} className={cn(rowClass, "items-start")}>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium">
                    {group.name} <span className="font-mono text-xs text-muted-foreground">{group.sku}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">{group.entries.map(e => `${e.seller.name}: ${e.text}`).join(" · ")}</span>
                </span>
                {group.entries.length > 1 && <Badge variant="warning">{fill(t.sellers, { count: group.entries.length })}</Badge>}
                <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </m.li>
          ))}
        </m.ul>
      ) : (
        <AllClear title={t.allOk} />
      )}
    </ContentCard>
  )
}
