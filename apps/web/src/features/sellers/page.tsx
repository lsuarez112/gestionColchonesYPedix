import { useOrders } from "@/lib/order-edits"
import { useMemo } from "react"
import { getAccount, getAlerts, getSellers, useData } from "@/api"
import { CardRail } from "@/components/kokonutui/carousel-cards"
import { PageHeader, Section } from "@/components/domain/page-header"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import labels from "@/data/labels.json"
import { useIsMobile } from "@/hooks/use-mobile"
import { getStats, type Period } from "@/lib/metrics"
import copy from "./copy.json"
import { DayTable } from "./day-table"
import { SellerCard } from "./seller-card"
import { fill, PERIODS, sellerAlerts, sortByAttention, usePeriod } from "./sellers-data"

/** Desde cuántas tiendas el escritorio pasa de grilla a carrusel (una fila de la grilla son 4). */
const RAIL_FROM = 4

/** Vendedores: una tarjeta por tienda (problemas primero) y la tabla "El día por tienda". */
export default function Page() {
  const sellers = useData(getSellers)
  const orders = useOrders()
  const alerts = useData(getAlerts)
  const { settings } = useData(getAccount)
  const [period, setPeriod] = usePeriod()

  const sorted = useMemo(() => sortByAttention(sellers, alerts, settings), [sellers, alerts, settings])
  const total = getStats(orders, null, period).sales
  const isMobile = useIsMobile()
  const useRail = sorted.length > RAIL_FROM || (isMobile && sorted.length > 2)
  const cards = sorted.map(seller => (
    <SellerCard key={seller.id} seller={seller} orders={orders} period={period} total={total} outOfSync={sellerAlerts(alerts, settings, seller.id).length} />
  ))

  return (
    <>
      <PageHeader
        title={copy.title}
        description={fill(copy.description, { count: sellers.length })}
        actions={
          <ToggleGroup variant="outline" spacing={0} value={[period]} onValueChange={v => { if (v[0]) setPeriod(v[0] as Period) }} aria-label={copy.periodLabel}>
            {PERIODS.map(p => <ToggleGroupItem key={p} value={p}>{labels.period[p]}</ToggleGroupItem>)}
          </ToggleGroup>
        }
      />

      {/* Pocas tiendas: grilla. Muchas (más de una fila en escritorio, o más de dos en el teléfono, donde
          apiladas ocupan varias pantallas): carrusel, con las que necesitan atención primero. */}
      {useRail ? (
        <CardRail label={copy.rail.label} previousLabel={copy.rail.previous} nextLabel={copy.rail.next}>
          {cards}
        </CardRail>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{cards}</div>
      )}

      <Section title={copy.day.title} description={copy.day.description} className="mt-8">
        <DayTable sellers={sorted} orders={orders} settings={settings} period={period} />
      </Section>
    </>
  )
}
