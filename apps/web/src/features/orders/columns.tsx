import { TriangleAlert } from "lucide-react"
import type { Order, Product, Seller, Settings } from "@/api/types"
import { SellerName } from "@/components/domain/seller-avatar"
import { OrderStatusBadge, WaitChip } from "@/components/domain/status-badges"
import { DataTableColumnHeader } from "@/components/data-table/column-header"
import type { DataTableColumn } from "@/components/data-table/data-table"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { formatCurrency, formatShortDate } from "@/lib/format"
import { shortages } from "@/lib/stock"
import copy from "./copy.json"
import { OrderNote } from "./order-note"
import { waitSortValue } from "./order-utils"

export interface OrderColumnsOptions {
  sellers: Seller[]
  settings: Settings
  products: Product[]
  /** Abre el detalle del pedido (botón de la primera columna). */
  onOpen: (order: Order) => void
  /** La ficha de un vendedor oculta esta columna. */
  showSeller?: boolean
}

/** El stock de su tienda no alcanza para cumplirlo. */
export function ShortageBadge({ order, products }: { order: Order; products: Product[] }) {
  return shortages(order, products).length > 0 && <Badge variant="warning"><TriangleAlert />{copy.shortageBadge}</Badge>
}

/** Lista de productos para el tooltip: "2 × Colchón…". */
export const productLines = (order: Order) => order.items.map(i => `${i.quantity} × ${i.name}`)

/** Columnas de la tabla de pedidos; las reutiliza la ficha del vendedor. */
export function createOrderColumns({ sellers, settings, products, onOpen, showSeller = true }: OrderColumnsOptions): DataTableColumn<Order>[] {
  const bySeller = new Map(sellers.map(s => [s.id, s]))
  const c = copy.columns

  const columns: DataTableColumn<Order>[] = [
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
  ]

  if (showSeller)
    columns.push({
      id: "sellerId",
      accessorFn: o => o.sellerId,
      enableSorting: false,
      meta: { title: c.seller, className: "whitespace-nowrap" },
      header: c.seller,
      cell: ({ row }) => {
        const seller = bySeller.get(row.original.sellerId)
        return seller ? <SellerName seller={seller} /> : row.original.sellerId
      },
    })

  columns.push(
    {
      id: "customerName",
      accessorFn: o => o.customerName,
      enableSorting: false,
      meta: { title: c.customer, className: "whitespace-nowrap" },
      header: c.customer,
      cell: ({ row }) => row.original.customerName,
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
      id: "products",
      accessorFn: o => o.items.map(i => i.name).join(" "),
      enableSorting: false,
      meta: { title: c.products, className: "max-w-36" },
      header: c.products,
      cell: ({ row }) => {
        const { items } = row.original
        return (
          <Tooltip>
            <TooltipTrigger render={<span className="flex max-w-36 min-w-0 items-baseline gap-1 text-left" />}>
              <span className="truncate">{items[0]?.name}</span>
              {items.length > 1 && <span className="shrink-0 text-muted-foreground">+{items.length - 1}</span>}
            </TooltipTrigger>
            <TooltipContent>
              {productLines(row.original).map(line => <span key={line} className="block">{line}</span>)}
            </TooltipContent>
          </Tooltip>
        )
      },
    },
    {
      id: "status",
      accessorFn: o => o.status,
      enableSorting: false,
      meta: { title: c.status, className: "whitespace-nowrap" },
      header: c.status,
      cell: ({ row }) => (
        <span className="flex w-28 flex-wrap items-center gap-1">
          <OrderStatusBadge status={row.original.status} />
          {row.original.status === "pending" && <WaitChip order={row.original} settings={settings} />}
          <ShortageBadge order={row.original} products={products} />
        </span>
      ),
    },
    {
      id: "total",
      accessorFn: o => o.total,
      meta: { title: c.total, className: "text-right whitespace-nowrap tabular-nums" },
      header: ({ column }) => <DataTableColumnHeader column={column} title={c.total} numeric />,
      cell: ({ row }) => formatCurrency(row.original.total),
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
  )
  return columns
}

/** Columnas que arrancan ocultas en la tabla de pedidos. */
export const HIDDEN_ORDER_COLUMNS = { wait: false }
