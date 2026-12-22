import type { ReactNode } from "react"
import { ClipboardPenLine } from "lucide-react"
import type { Order, Product, Seller, Settings } from "@/api/types"
import { SellerName } from "@/components/domain/seller-avatar"
import { OrderStatusBadge, WaitChip } from "@/components/domain/status-badges"
import { useScrollPages } from "@/hooks/use-scroll-pages"
import { formatCurrency, formatShortDate } from "@/lib/format"
import { ShortageBadge } from "./columns"
import copy from "./copy.json"

/** Pedidos como tarjetas tocables (teléfono); las siguientes entran al bajar. */
export function OrderCards({ orders, sellers, settings, products, onOpen, empty }: {
  orders: Order[]
  sellers: Seller[]
  settings: Settings
  products: Product[]
  onOpen: (order: Order) => void
  /** Estado vacío (con su acción), el mismo que usa la tabla. */
  empty: ReactNode
}) {
  const bySeller = new Map(sellers.map(s => [s.id, s]))
  const [visible, more] = useScrollPages(orders)

  if (!orders.length)
    return <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">{empty}</div>

  return (
    <div className="relative">
      <ul className="flex flex-col gap-2" aria-label={copy.title}>
        {visible.map(order => {
          const seller = bySeller.get(order.sellerId)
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
                <span className="flex items-start justify-between gap-3">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{order.customerName}</span>
                    {seller && <SellerName seller={seller} className="text-[0.8125rem] text-muted-foreground" />}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">{formatCurrency(order.total)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <OrderStatusBadge status={order.status} />
                  {order.status === "pending" && <WaitChip order={order} settings={settings} label={copy.waitingLabel} />}
                  <ShortageBadge order={order} products={products} />
                </span>
                {/* La observación se edita en el detalle; acá solo se lee. */}
                {order.notes && (
                  <span className="flex items-start gap-1.5 rounded-md bg-muted/60 px-2 py-1.5 text-xs text-muted-foreground">
                    <ClipboardPenLine className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                    <span className="line-clamp-2">{order.notes}</span>
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
      {more}
    </div>
  )
}
