import { TriangleAlert } from "lucide-react"
import type { Order, Product, Seller, Settings } from "@/api/types"
import { SellerName } from "@/components/domain/seller-avatar"
import { OrderStatusBadge, WaitChip } from "@/components/domain/status-badges"
import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableColumn } from "@/components/data-table/data-table"
import { Badge } from "@/components/ui/badge"
import { formatCurrency, formatShortDate } from "@/lib/format"
import { shortages } from "@/lib/stock"
import copy from "./copy.json"
import { OrderActions } from "./order-actions"
import { OrderNote } from "./order-note"
import { waitSortValue } from "./order-utils"

export interface OrderColumnsOptions {
  sellers: Seller[]
  settings: Settings
  products: Product[]
  /** Abre el detalle del pedido (botón de la primera columna). */
  onOpen: (order: Order) => void
  /** La ficha de un vendedor no lo repite debajo del cliente. */
  showSeller?: boolean
}

/** El stock de su tienda no alcanza para cumplirlo. */
export function ShortageBadge({ order, products }: { order: Order; products: Product[] }) {
  return shortages(order, products).length > 0 && <Badge variant="warning"><TriangleAlert />{copy.shortageBadge}</Badge>
}

/** Columnas de la tabla de pedidos; las reutiliza la ficha del vendedor. */
export function createOrderColumns({ sellers, settings, products, onOpen, showSeller = true }: OrderColumnsOptions): DataTableColumn<Order>[] {
  const bySeller = new Map(sellers.map(s => [s.id, s]))
  const c = copy.columns

  return [
    {
      id: "number",
      accessorFn: o => o.number,
      enableHiding: false,
      enableSorting: false,
      meta: { title: c.number },
      header: c.number,
      cell: ({ row }) => (
        <button
          type="button"
          onClick={e => { e.stopPropagation(); onOpen(row.original) }}
          aria-label={`${copy.openOrder} ${row.original.number}`}
          className="-mx-1 rounded-md px-1 font-mono text-[0.8125rem] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          {row.original.number}
        </button>
      ),
    },
    {
      id: "createdAt",
      accessorFn: o => o.createdAt.getTime(),
      sortDescFirst: true,
      meta: { title: c.date, className: "whitespace-nowrap" },
      header: ({ column }) => <DataTableColumnHeader column={column} title={c.date} />,
      cell: ({ row }) => <span className="text-muted-foreground">{formatShortDate(row.original.createdAt)}</span>,
    },
    {
      id: "customerName",
      // La búsqueda de la tabla encuentra también por vendedor o artículo.
      accessorFn: o => [o.customerName, bySeller.get(o.sellerId)?.name, ...o.items.map(i => i.name)].join(" "),
      enableHiding: false,
      enableSorting: false,
      meta: { className: "w-full max-w-0 min-w-48" },
      header: c.customer,
      cell: ({ row }) => {
        const seller = showSeller && bySeller.get(row.original.sellerId)
        return (
          <span className="flex flex-col">
            <span className="truncate font-medium">{row.original.customerName}</span>
            {seller && <SellerName seller={seller} className="text-xs text-muted-foreground" />}
          </span>
        )
      },
    },
    {
      id: "notes",
      accessorFn: o => o.notes ?? "",
      enableSorting: false,
      meta: { title: c.notes },
      header: c.notes,
      cell: ({ row }) => <OrderNote order={row.original} />,
    },
    {
      id: "flags",
      enableSorting: false,
      meta: { title: c.flags, className: "whitespace-nowrap" },
      header: c.flags,
      cell: ({ row }) => (
        <span className="flex items-center gap-1">
          {row.original.status === "pending" && <WaitChip order={row.original} settings={settings} />}
          <ShortageBadge order={row.original} products={products} />
        </span>
      ),
    },
    {
      id: "status",
      accessorFn: o => o.status,
      enableSorting: false,
      meta: { title: c.status, className: "whitespace-nowrap" },
      header: c.status,
      cell: ({ row }) => <OrderStatusBadge status={row.original.status} />,
    },
    {
      id: "total",
      accessorFn: o => o.total,
      meta: { title: c.total, className: "text-right whitespace-nowrap tabular-nums" },
      header: ({ column }) => <DataTableColumnHeader column={column} title={c.total} numeric />,
      cell: ({ row }) => formatCurrency(row.original.total),
    },
    {
      id: "actions",
      enableHiding: false,
      enableSorting: false,
      meta: { className: "w-px pl-0! text-right" },
      header: () => <span className="sr-only">{c.actions}</span>,
      cell: ({ row }) => <OrderActions order={row.original} seller={bySeller.get(row.original.sellerId)} />,
    },
    // Columna oculta: permite el orden "Mayor espera" (los por confirmar, del que más espera al que menos).
    {
      id: "wait",
      accessorFn: waitSortValue,
      enableHiding: false,
      sortDescFirst: true,
      header: () => null,
      cell: () => null,
    },
  ]
}

/** Columnas que arrancan ocultas en la tabla de pedidos. */
export const HIDDEN_ORDER_COLUMNS = { notes: false, wait: false }
