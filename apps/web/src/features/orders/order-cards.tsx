import type { ReactNode } from "react"
import { StickyNote } from "lucide-react"
import type { Order, Product, Seller, Settings } from "@/api/types"
import { SellerName } from "@/components/domain/seller-avatar"
import { OrderStatusBadge, WaitChip } from "@/components/domain/status-badges"
import { Button } from "@/components/ui/button"
import { formatCurrency, formatShortDate } from "@/lib/format"
import { ShortageBadge } from "./columns"
import copy from "./copy.json"

/** Pedidos como tarjetas tocables (teléfono), con "Cargar más" en lugar de páginas. */
export function OrderCards({ orders, sellers, settings, products, pageSize = 10, shown, onShowMore, onOpen, empty }: {
  orders: Order[]
  sellers: Seller[]
  settings: Settings
  products: Product[]
  pageSize?: number
  shown: number
  onShowMore: () => void
  onOpen: (order: Order) => void
  /** Estado vacío (con su acción), el mismo que usa la tabla. */
  empty: ReactNode
}) {
  const bySeller = new Map(sellers.map(s => [s.id, s]))
  const visible = orders.slice(0, shown)
  const remaining = orders.length - visible.length

  if (!orders.length)
    return <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">{empty}</div>

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2" aria-label={copy.title}>
        {visible.map(order => {
          const seller = bySeller.get(order.sellerId)
          const first = order.items[0]
          return (
            <li key={order.number}>
              <button
                type="button"
                onClick={() => onOpen(order)}
                aria-label={`${copy.openOrder} ${order.number}`}
                className="flex w-full flex-col gap-2 rounded-xl bg-panel p-3.5 ring-1 ring-foreground/10 text-left shadow-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-mono text-sm font-medium">{order.number}</span>
                  <span className="text-xs text-muted-foreground">{formatShortDate(order.createdAt)}</span>
                </span>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">{order.customerName}</span>
                  <span className="shrink-0 font-medium tabular-nums">{formatCurrency(order.total)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <OrderStatusBadge status={order.status} />
                  {order.status === "pending" && <WaitChip order={order} settings={settings} />}
                  <ShortageBadge order={order} products={products} />
                </span>
                <span className="flex items-center justify-between gap-3 text-[0.8125rem] text-muted-foreground">
                  {seller && <SellerName seller={seller} className="shrink-0 text-foreground" />}
                  <span className="flex min-w-0 items-baseline gap-1">
                    <span className="truncate">{first?.name}</span>
                    {order.items.length > 1 && <span className="shrink-0">+{order.items.length - 1}</span>}
                  </span>
                </span>
                {/* La observación se edita en el detalle; acá solo se lee. */}
                {order.notes && (
                  <span className="flex items-start gap-1.5 rounded-md bg-muted/60 px-2 py-1.5 text-xs text-muted-foreground">
                    <StickyNote className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                    <span className="line-clamp-2">{order.notes}</span>
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
      {remaining > 0 ? (
        <Button variant="outline" size="lg" className="max-md:h-11" onClick={onShowMore}>
          {copy.mobile.loadMore} {Math.min(remaining, pageSize)}
          <span className="text-muted-foreground">· {copy.mobile.remaining} {remaining}</span>
        </Button>
      ) : (
        <p className="text-center text-[0.8125rem] text-muted-foreground">{copy.mobile.noMore}</p>
      )}
    </div>
  )
}
