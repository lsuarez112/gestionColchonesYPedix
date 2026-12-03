import { useMemo, useState } from "react"
import { Link, useNavigate } from "react-router"
import { ArrowRight, ReceiptText } from "lucide-react"
import { getProducts, useData } from "@/api"
import type { Order, Seller, Settings } from "@/api/types"
import { DataTable } from "@/components/data-table/data-table"
import { EmptyState } from "@/components/domain/empty-state"
import { Button } from "@/components/ui/button"
import { useIsMobile } from "@/hooks/use-mobile"
import { daysAgo, fill, formatCurrency, plural } from "@/lib/format"
import { PERIOD_DAYS, summarize, type Period } from "@/lib/metrics"
import { createOrderColumns, HIDDEN_ORDER_COLUMNS } from "../orders/columns"
import { OrderCards } from "../orders/order-cards"
import copy from "./copy.json"
import { OfflineEmpty } from "./offline-empty"
import { orderLink, ordersLink } from "./sellers-data"

const PAGE = 10

/** Pedidos del vendedor en el período. Reutiliza las columnas de Pedidos; abrir uno navega a /pedidos?pedido=. */
export function OrdersTab({ seller, orders, sellers, settings, period }: { seller: Seller; orders: Order[]; sellers: Seller[]; settings: Settings; period: Period }) {
  const t = copy.orders
  const navigate = useNavigate()
  const products = useData(getProducts)
  const isMobile = useIsMobile()
  const [shown, setShown] = useState(PAGE)
  const [from, to] = PERIOD_DAYS[period]
  const inPeriod = useMemo(
    () =>
      orders
        .filter(o => o.sellerId === seller.id && daysAgo(o.createdAt) >= from && daysAgo(o.createdAt) < to)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    [orders, seller.id, from, to],
  )
  const open = (order: Order) => navigate(orderLink(order.number, period, seller.id))
  const columns = useMemo(
    () => createOrderColumns({ sellers, settings, products, onOpen: open, showSeller: false }),
    // `open` solo depende de navigate, del período y del vendedor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sellers, settings, products, period, seller.id],
  )

  const pending = inPeriod.filter(o => o.status === "pending").length
  const summary = summarize(inPeriod)
  const line = [
    plural(inPeriod.length, "pedido", "pedidos"),
    `${formatCurrency(summary.sales)} ${t.sales}`,
    ...(pending ? [fill(t.pending, { count: pending })] : []),
  ].join(" · ")

  const empty =
    seller.connection !== "ok" && period === "today" ? (
      <OfflineEmpty seller={seller} />
    ) : (
      <EmptyState
        size="sm"
        icon={ReceiptText}
        title={t.empty}
        description={t.emptyDescription}
        action={period === "d30" ? undefined : { label: t.emptyAction, to: `/vendedores/${seller.id}/pedidos?periodo=d30` }}
      />
    )

  return (
    <div className="flex flex-col gap-3">
      {inPeriod.length > 0 && <p className="text-[0.8125rem] text-muted-foreground">{line}</p>}
      {isMobile ? (
        <OrderCards orders={inPeriod} sellers={sellers} settings={settings} products={products} pageSize={PAGE} shown={shown} onShowMore={() => setShown(n => n + PAGE)} onOpen={open} empty={empty} />
      ) : (
        <DataTable
          label={fill(t.label, { name: seller.name })}
          columns={columns}
          data={inPeriod}
          search={{ placeholder: t.search }}
          initialSorting={[{ id: "createdAt", desc: true }]}
          initialHidden={HIDDEN_ORDER_COLUMNS}
          onRowClick={open}
          empty={empty}
        />
      )}
      {inPeriod.length > 0 && (
        <div>
          <Button variant="link" size="sm" className="h-auto px-0 text-[0.8125rem]" nativeButton={false} render={<Link to={ordersLink(period, seller.id)} />}>
            {t.openInOrders}
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      )}
    </div>
  )
}
