import { useMemo } from "react"
import { Link, useNavigate } from "react-router"
import type { Order, Seller, Settings } from "@/api/types"
import { DataTable, type DataTableColumn } from "@/components/data-table/data-table"
import { SellerName } from "@/components/domain/seller-avatar"
import { MissingValue, WaitChip } from "@/components/domain/status-badges"
import { useIsMobile } from "@/hooks/use-mobile"
import { formatLastRead, timeAgo } from "@/lib/format"
import { getStats, pendingOrders, type Period } from "@/lib/metrics"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { fill } from "./sellers-data"

interface DayRow {
  seller: Seller
  /** Pedidos de hoy; null si la tienda no se pudo leer. */
  orders: number | null
  pending: number | null
  longest: Order | null
}

function buildRows(sellers: Seller[], orders: Order[]): DayRow[] {
  const pending = pendingOrders(orders)
  return sellers.map(seller => {
    const ok = seller.connection === "ok"
    const own = pending.filter(o => o.sellerId === seller.id)
    return { seller, orders: ok ? getStats(orders, seller.id, "today").orders : null, pending: ok ? own.length : null, longest: ok ? own[0] ?? null : null }
  })
}

const lastRead = (seller: Seller) =>
  seller.connection === "ok" ? timeAgo(seller.minutesSinceRead) : fill(copy.card.noData, { when: formatLastRead(seller.minutesSinceRead) })

/** "El día por tienda": pedidos de hoy, por confirmar, espera más larga y última lectura. */
export function DayTable({ sellers, orders, settings, period }: { sellers: Seller[]; orders: Order[]; settings: Settings; period: Period }) {
  const t = copy.day
  const isMobile = useIsMobile()
  const navigate = useNavigate()
  const rows = useMemo(() => buildRows(sellers, orders), [sellers, orders])
  const href = (seller: Seller) => `/vendedores/${seller.id}?periodo=${period}`
  const value = (n: number | null, seller: Seller) => (n === null ? <MissingValue seller={seller} /> : n)
  const wait = (row: DayRow) =>
    row.orders === null ? <MissingValue seller={row.seller} /> : row.longest ? <WaitChip order={row.longest} settings={settings} /> : <span className="text-muted-foreground">{t.noWait}</span>

  const columns = useMemo<DataTableColumn<DayRow>[]>(() => [
    {
      id: "store",
      accessorFn: r => r.seller.name,
      enableHiding: false,
      header: t.store,
      cell: ({ row }) => (
        <Link
          to={href(row.original.seller)}
          onClick={e => e.stopPropagation()}
          aria-label={`${t.open} ${row.original.seller.name}`}
          className="-mx-1 rounded-md px-1 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <SellerName seller={row.original.seller} />
        </Link>
      ),
    },
    {
      id: "orders",
      accessorFn: r => r.orders,
      meta: { title: t.orders, className: "text-right tabular-nums" },
      header: t.orders,
      cell: ({ row }) => value(row.original.orders, row.original.seller),
    },
    {
      id: "pending",
      accessorFn: r => r.pending,
      meta: { title: t.pending, className: "text-right tabular-nums" },
      header: t.pending,
      cell: ({ row }) => value(row.original.pending, row.original.seller),
    },
    {
      id: "longest",
      accessorFn: r => r.longest?.number,
      meta: { title: t.longestWait },
      header: t.longestWait,
      cell: ({ row }) => wait(row.original),
    },
    {
      id: "lastRead",
      accessorFn: r => r.seller.minutesSinceRead,
      meta: { title: t.lastRead, className: "whitespace-nowrap" },
      header: t.lastRead,
      cell: ({ row }) => (
        <span className={cn(row.original.seller.connection === "ok" ? "text-muted-foreground" : "font-medium text-delete-ink")}>{lastRead(row.original.seller)}</span>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [settings, period])

  if (isMobile)
    return (
      <ul className="flex flex-col gap-2" aria-label={t.title}>
        {rows.map(row => (
          <li key={row.seller.id}>
            <Link
              to={href(row.seller)}
              className="flex flex-col gap-2.5 rounded-xl bg-panel p-3.5 shadow-card ring-1 ring-foreground/10 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
            >
              <span className="font-medium"><SellerName seller={row.seller} /></span>
              <span className="grid grid-cols-2 gap-x-4 gap-y-2 text-[0.8125rem]">
                <Item label={t.orders}>{value(row.orders, row.seller)}</Item>
                <Item label={t.pending}>{value(row.pending, row.seller)}</Item>
                <Item label={t.longestWait}>{wait(row)}</Item>
                <Item label={t.lastRead}>{lastRead(row.seller)}</Item>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    )

  return <DataTable label={t.title} columns={columns} data={rows} compact empty={t.none} onRowClick={r => navigate(href(r.seller))} />
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col items-start gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="tabular-nums">{children}</span>
    </span>
  )
}
