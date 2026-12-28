import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router"
import { ChartColumn, Download } from "lucide-react"
import { getAccount, getOrders, getSellers, useData } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { Button } from "@/components/ui/button"
import { SmoothTab } from "@/components/kokonutui/smooth-tab"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import labels from "@/data/labels.json"
import type { Period } from "@/lib/metrics"
import { withNoSeller } from "@/lib/no-seller"
import { CalendarView, type CalendarView as View } from "./calendar"
import copy from "./copy.json"
import { ExportDialog } from "./export-dialog"
import { ALL_SELLERS, type ExportOptions, type ExportPeriod } from "./export-report"
import { buildReportData, isoDate, isValidIso, parseIso, addDays, mondayOf } from "./report-data"
import { SummaryView, type Measure } from "./summary"

const PERIODS = Object.keys(labels.period) as Period[]
const VIEWS: View[] = ["month", "week", "day"]
const VIEW_PARAM: Record<View, string> = { month: "mes", week: "semana", day: "dia" }
const EXPORT_OF_PERIOD: Record<Period, ExportPeriod> = { today: "today", d7: "d7", d30: "d30" }

/**
 * Reportes: resumen (indicadores, gráficos y tabla por vendedor) y calendario. Todo lo que se elige vive en la
 * URL (?vista, ?periodo, ?medida, ?cal, ?fecha) para poder compartir la pantalla tal cual se ve.
 */
export default function Page() {
  const orders = useData(getOrders)
  const allSellers = useData(getSellers)
  const sellers = useMemo(() => withNoSeller(allSellers, orders, labels.noSeller), [allSellers, orders])
  const { settings } = useData(getAccount)
  const [params, setParams] = useSearchParams()
  const data = useMemo(() => buildReportData(orders, sellers), [orders, sellers])

  const tab = params.get("vista") === "calendario" ? "calendar" : "summary"
  const period = PERIODS.find(p => p === params.get("periodo")) ?? "d7"
  const measure: Measure = params.get("medida") === "pedidos" ? "orders" : "sales"
  const view = VIEWS.find(v => VIEW_PARAM[v] === params.get("cal")) ?? "month"
  const dateParam = params.get("fecha")
  const reference = isValidIso(dateParam) ? parseIso(dateParam) : data.today

  const update = (changes: Record<string, string | null>) =>
    setParams(prev => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(changes)) { if (value === null) next.delete(key); else next.set(key, value) }
      return next
    }, { replace: true })

  // ?exportar=1 (herramientas rápidas de la barra superior) abre el diálogo, también estando ya en Reportes,
  // y se borra de la URL para que volver atrás no lo reabra.
  const wantsExport = params.has("exportar")
  const [exportOpen, setExportOpen] = useState(wantsExport)
  const [seenExport, setSeenExport] = useState(wantsExport)
  if (wantsExport !== seenExport) {
    setSeenExport(wantsExport)
    if (wantsExport) setExportOpen(true)
  }
  useEffect(() => {
    if (wantsExport) update({ exportar: null })
  })
  const [exportOptions, setExportOptions] = useState<ExportOptions>({ type: "sellers", period: "d30", sellerId: ALL_SELLERS, group: "day", format: "excel", from: isoDate(addDays(data.today, -29)), to: isoDate(data.today) })

  // Desde el calendario se propone exportar justo lo que se está viendo (ese mes, esa semana o ese día).
  const openExport = (preset: Partial<ExportOptions>) => { setExportOptions(o => ({ ...o, ...preset })); setExportOpen(true) }
  const exportVisible = (): Partial<ExportOptions> => {
    const monday = mondayOf(reference)
    const [from, to] = view === "month" ? [new Date(reference.getFullYear(), reference.getMonth(), 1), new Date(reference.getFullYear(), reference.getMonth() + 1, 0)]
      : view === "week" ? [monday, addDays(monday, 6)] : [reference, reference]
    const inside = (d: Date) => isoDate(d < data.firstDay ? data.firstDay : d > data.today ? data.today : d)
    return { type: view === "day" ? "detail" : "time", group: "day", period: "dates", sellerId: ALL_SELLERS, from: inside(from), to: inside(to) }
  }
  const exportFromHeader = () => openExport(tab === "calendar" ? exportVisible() : { type: "sellers", period: EXPORT_OF_PERIOD[period], sellerId: ALL_SELLERS })

  const periodToggle = (
    <ToggleGroup variant="outline" spacing={0} value={[period]} onValueChange={v => { if (v[0]) update({ periodo: v[0] === "d7" ? null : v[0] }) }} aria-label={copy.periodLabel}>
      {PERIODS.map(p => <ToggleGroupItem key={p} value={p} className="max-md:h-11">{labels.period[p]}</ToggleGroupItem>)}
    </ToggleGroup>
  )

  if (!orders.length)
    return (
      <>
        <PageHeader title={copy.title} description={copy.description} />
        <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
          <EmptyState icon={ChartColumn} title={copy.empty.noOrders.title} description={copy.empty.noOrders.description} action={{ label: copy.empty.noOrders.action, to: "/pedidos?nuevo=1" }} />
        </div>
      </>
    )

  return (
    <>
      <PageHeader
        title={copy.title}
        description={copy.description}
        actions={<Button variant="outline" className="max-md:h-11" onClick={exportFromHeader}><Download data-icon="inline-start" />{copy.export}</Button>}
      />

      <SmoothTab
        label={copy.tabsLabel}
        value={tab}
        onChange={v => update({ vista: v === "calendar" ? "calendario" : null })}
        aside={tab === "summary" && periodToggle}
        items={[
          {
            id: "summary",
            title: copy.tabs.summary,
            content: (
              <SummaryView
                orders={orders}
                sellers={sellers}
                period={period}
                measure={measure}
                onMeasure={m => update({ medida: m === "orders" ? "pedidos" : null })}
                data={data}
                onExport={() => openExport({ type: "sellers", period: EXPORT_OF_PERIOD[period], sellerId: ALL_SELLERS })}
              />
            ),
          },
          {
            id: "calendar",
            title: copy.tabs.calendar,
            content: (
              <CalendarView
                orders={orders}
                sellers={sellers}
                settings={settings}
                data={data}
                view={view}
                reference={reference}
                onChange={(v, d) => update({ cal: v === "month" ? null : VIEW_PARAM[v], fecha: +d === +data.today ? null : isoDate(d) })}
              />
            ),
          },
        ]}
      />

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} options={exportOptions} onChange={setExportOptions} orders={orders} sellers={sellers} settings={settings} data={data} />
    </>
  )
}
