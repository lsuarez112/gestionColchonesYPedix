import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { m } from "motion/react"
import { ChartPie, Check, ChevronRight } from "lucide-react"
import { CURRENT_USER_ID } from "@/api"
import type { Order, Seller, Settings } from "@/api/types"
import { PieCenter } from "@/components/charts/pie-center"
import { PieChart } from "@/components/charts/pie-chart"
import { PieTicks } from "@/components/charts/pie-ticks"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { SellerDot, sellerColor } from "@/components/domain/seller-avatar"
import { WaitChip } from "@/components/domain/status-badges"
import { Badge } from "@/components/ui/badge"
import { fill, formatCurrency, formatLastRead, plural } from "@/lib/format"
import { sellerIdOf } from "@/lib/no-seller"
import { getStats } from "@/lib/metrics"
import { listItem, staggerList } from "@/lib/motion"
import { isAdmin } from "@/lib/session"
import { cn } from "@/lib/utils"
import { RollingNumber } from "@/components/domain/rolling-number"
import copy from "./copy.json"

const rowClass = "flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-2 -mx-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"

/* ---------- Ventas de hoy por vendedor ---------- */
/**
 * Dona con la parte de cada vendedor en lo vendido hoy (el centro da el porcentaje de la que se señala) y, al
 * lado, la lista con el importe: los números no dependen de leer el gráfico, y pasar por una fila resalta su
 * porción. Los que no se pudieron leer quedan en la lista, fuera de la dona (lo de hoy no se conoce).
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
                    title={online ? fill(t.tooltip, { orders: plural(stats.orders, t.orders[0], t.orders[1]), pending: stats.pending }) : undefined}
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
      to="/pedidos?estado=pending&orden=espera"
      linkLabel={fill(t.link, { count: pending.length })}
      className={className}
    >
      <m.ul variants={staggerList} initial="hidden" animate="visible" className="flex flex-col gap-0.5">
          {top.map(order => {
            const seller = sellers.get(sellerIdOf(order))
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
    </ContentCard>
  )
}

/* ---------- Lo que hay que resolver hoy ---------- */
export interface Task {
  id: string
  to: string
  title: ReactNode
  detail: ReactNode
  aside?: ReactNode
}

/** Cola de trabajo: cada renglón lleva a donde se resuelve. Sin renglones no se muestra. */
export function TaskCard({ title, items, to, linkLabel }: { title: string; items: Task[]; to: string; linkLabel: string }) {
  if (!items.length) return null
  return (
    <ContentCard title={title} headerAction={<Badge variant="neutral"><RollingNumber value={items.length} /></Badge>} to={to} linkLabel={linkLabel}>
      <ul className="flex flex-col gap-0.5">
        {items.map(item => (
          <li key={item.id}>
            <Link to={item.to} className={rowClass}>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium text-pretty">{item.title}</span>
                <span className="text-xs text-muted-foreground text-pretty">{item.detail}</span>
              </span>
              {item.aside}
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </ContentCard>
  )
}

/** Número y cliente de un pedido, como título de un renglón. */
export const orderTitle = (order: Order) => <><span className="font-mono text-[0.8125rem] text-muted-foreground">{order.number}</span> {order.customerName}</>

/* ---------- Primeros pasos ---------- */
export function SetupCard({ steps }: { steps: { id: keyof typeof copy.setup.steps; done: boolean; to: string; adminOnly?: boolean; allowed?: boolean }[] }) {
  const t = copy.setup
  const next = steps.find(s => !s.done)
  return (
    <ContentCard title={t.title} description={t.description} bodyClassName="max-h-none">
      <ol className="flex flex-col gap-1">
        {steps.map(({ id, done, to, adminOnly, allowed = true }, i) => {
          const blocked = !done && ((adminOnly && !isAdmin()) || !allowed)
          const row = (
            <>
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums", done ? "bg-accept-soft text-accept-ink" : next?.id === id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                {done ? <Check className="size-4" aria-label={t.done} /> : i + 1}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn("text-sm font-medium", done && "text-muted-foreground")}>{t.steps[id].title}</span>
                {!done && <span className="text-xs text-muted-foreground text-pretty">{t.steps[id].description} {blocked && (adminOnly ? t.admin : t.noPermission)}</span>}
              </span>
            </>
          )
          return (
            <li key={id}>
              {done || blocked
                ? <span className={cn(rowClass, "hover:bg-transparent")}>{row}</span>
                : <Link to={to} className={rowClass}>{row}<ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></Link>}
            </li>
          )
        })}
      </ol>
    </ContentCard>
  )
}
