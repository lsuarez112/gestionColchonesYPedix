import { useMemo } from "react"
import { UserPlus } from "lucide-react"
import { getAccount, getOrders, getSellers, getStores, useData } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { CardRail } from "@/components/kokonutui/carousel-cards"
import { PageHeader, Section } from "@/components/domain/page-header"
import { Separator } from "@/components/ui/separator"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import labels from "@/data/labels.json"
import { useIsMobile } from "@/hooks/use-mobile"
import { getStats, type Period } from "@/lib/metrics"
import copy from "./copy.json"
import { DayTable } from "./day-table"
import { SellerCard } from "./seller-card"
import { PERIODS, sortByAttention, storeNames, usePeriod } from "./sellers-data"

/** Desde cuántos vendedores el escritorio pasa de grilla a carrusel (una fila de la grilla son 4). */
const RAIL_FROM = 4

/** Vendedores: la tabla "El día por vendedor" y, debajo, una tarjeta por cada uno (los que necesitan atención primero). */
export default function Page() {
  const sellers = useData(getSellers)
  const orders = useData(getOrders)
  const stores = useData(getStores)
  const { settings } = useData(getAccount)
  const [period, setPeriod] = usePeriod()

  const sorted = useMemo(() => sortByAttention(sellers.filter(s => s.active), orders), [sellers, orders])
  const total = getStats(orders, null, period).sales
  const isMobile = useIsMobile()
  const useRail = sorted.length > RAIL_FROM || (isMobile && sorted.length > 2)
  const cards = sorted.map(seller => (
    <SellerCard key={seller.id} seller={seller} orders={orders} period={period} total={total} stores={storeNames(seller, stores)} />
  ))

  if (!sorted.length)
    return (
      <>
        <PageHeader title={copy.title} />
        <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
          <EmptyState icon={UserPlus} title={copy.empty.title} description={copy.empty.description} action={{ label: copy.empty.action, to: "/configuracion?seccion=vendedores" }} />
        </div>
      </>
    )

  return (
    <>
      <PageHeader
        title={copy.title}
        description={copy.description}
        actions={
          <ToggleGroup variant="outline" spacing={0} value={[period]} onValueChange={v => { if (v[0]) setPeriod(v[0] as Period) }} aria-label={copy.periodLabel}>
            {PERIODS.map(p => <ToggleGroupItem key={p} value={p} className="max-md:h-11">{labels.period[p]}</ToggleGroupItem>)}
          </ToggleGroup>
        }
      />

      {/* El resumen va primero: su forma no cambia, y las tarjetas debajo sí crecen con los vendedores. */}
      <Section title={copy.day.title} description={copy.day.description} className="mt-0">
        <DayTable sellers={sorted} orders={orders} settings={settings} period={period} />
      </Section>

      <Separator className="my-8 bg-foreground/8" />

      {/* Pocos: grilla. Muchos (más de una fila en escritorio, o más de dos en el teléfono, donde
          apiladas ocupan varias pantallas): carrusel, con los que necesitan atención primero. */}
      {useRail ? (
        <CardRail label={copy.rail.label} previousLabel={copy.rail.previous} nextLabel={copy.rail.next}>
          {cards}
        </CardRail>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{cards}</div>
      )}
    </>
  )
}
