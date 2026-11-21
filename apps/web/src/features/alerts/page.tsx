import { useMemo, useState } from "react"
import { useSearchParams } from "react-router"
import { CircleCheck, EyeOff, FilterX, SearchX, SlidersHorizontal, X } from "lucide-react"
import { CURRENT_USER_ID, getAccount, getAlerts, getCatalog, getSellers, useData } from "@/api"
import type { Alert, AlertField } from "@/api/types"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useIsMobile } from "@/hooks/use-mobile"
import { formatDayMonth, plural } from "@/lib/format"
import { isSilenced, openAlerts, severity, unresolvedFields } from "@/lib/metrics"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import type { GroupData, GroupItem } from "./alert-group"
import { AlertCard } from "./alert-card"
import { AlertDetailHeader, AlertList, NoSelection, selectionKey } from "./alert-inbox"
import {
  ALL, addDays, alertKey, buildNotice, fieldKey, fill, labelOfField, TYPE_GROUPS, visibleFields,
  type FieldOverride, type NoticeItem, type Status, type View,
} from "./alert-utils"
import copy from "./copy.json"
import { FilterSelect } from "./filter-select"
import { NoticeDialog } from "./notice-dialog"

const t = copy
/** Punto de color de cada tipo en los chips (mismo color que la franja de cada fila). */
const TYPE_DOT = { 1: "bg-delete", 2: "bg-warning", 3: "bg-edit" } as const

export default function Page() {
  const baseAlerts = useData(getAlerts)
  const catalog = useData(getCatalog)
  const sellers = useData(getSellers)
  const { settings, users } = useData(getAccount)
  const isMobile = useIsMobile()
  const [params, setParams] = useSearchParams()

  // Decisiones simuladas en estado local (ignorar, posponer, avisar, tomar) hasta que exista el backend.
  const [overrides, setOverrides] = useState<Record<string, FieldOverride>>({})
  const [notices, setNotices] = useState<Record<string, { minutesAgo: number; by: string }>>({})
  const [claims, setClaims] = useState<Record<string, string | null>>({})
  const [queue, setQueue] = useState<NoticeItem[]>([])
  const [queueTotal, setQueueTotal] = useState(0)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const alerts = useMemo<Alert[]>(
    () =>
      baseAlerts.map(a => {
        const key = alertKey(a)
        return {
          ...a,
          notified: key in notices ? notices[key] : a.notified,
          claimedBy: key in claims ? claims[key] : a.claimedBy,
          fields: a.fields.map(f => {
            const o = overrides[fieldKey(a, f)]
            return o ? { ...f, ignored: o.ignored, snoozedDays: o.snoozedDays } : f
          }),
        }
      }),
    [baseAlerts, overrides, notices, claims],
  )
  const bySeller = useMemo(() => new Map(sellers.map(s => [s.id, s])), [sellers])

  // Todo lo elegido en pantalla vive en la URL: ?vendedor= ?sku= ?tipo=1|2|3 ?estado=ignoradas ?vista=producto
  const sellerId = sellers.find(s => s.id === params.get("vendedor"))?.id ?? ALL
  const sku = catalog.products.find(p => p.sku === params.get("sku"))?.sku ?? ALL
  const type = TYPE_GROUPS.map(String).find(g => g === params.get("tipo")) ?? ALL
  const status: Status = params.get("estado") === "ignoradas" ? "silenced" : "open"
  const vista = params.get("vista")
  // Sin vista explícita: un producto (viene de Hoy) se ve por producto; el resto, por vendedor.
  const view: View = vista === "producto" ? "product" : vista === "vendedor" ? "seller" : sku !== ALL && sellerId === ALL ? "product" : "seller"

  const setParam = (updates: Record<string, string | null>) =>
    setParams(prev => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(updates)) {
        if (v == null || v === ALL) next.delete(k)
        else next.set(k, v)
      }
      return next
    }, { replace: true })

  const open = useMemo(() => openAlerts(alerts, settings), [alerts, settings])
  const affected = new Set(open.map(a => a.sellerId)).size
  const hasSilenced = alerts.some(a => !a.resolved && a.fields.some(isSilenced))

  const groups = useMemo<GroupData[]>(() => {
    const items = alerts
      .filter(a => (sellerId === ALL || a.sellerId === sellerId) && (sku === ALL || a.sku === sku))
      .map(alert => ({ alert, fields: visibleFields(alert, settings, catalog, status, type), severity: severity(alert, settings, catalog.fields) }))
      .filter(i => i.fields.length)
      .sort((x, y) => x.severity - y.severity || y.alert.detectedHoursAgo - x.alert.detectedHoursAgo)
    const critical = (g: GroupData) => g.items.filter(i => i.severity === 1).length
    const made: GroupData[] = view === "seller"
      ? sellers.map(s => ({ key: `v:${s.id}`, seller: s, items: items.filter(i => i.alert.sellerId === s.id) }))
      : catalog.products.map(p => ({ key: `p:${p.sku}`, sku: p.sku, name: p.name, items: items.filter(i => i.alert.sku === p.sku) }))
    return made
      .filter(g => g.items.length)
      .sort((x, y) => critical(y) - critical(x) || y.items.length - x.items.length)
  }, [alerts, settings, catalog, sellers, sellerId, sku, type, status, view])

  // Cuántos productos de cada tipo hay con los demás filtros puestos (para los chips del filtro de tipo).
  const typeCounts = useMemo(() => {
    const scoped = alerts.filter(a => (sellerId === ALL || a.sellerId === sellerId) && (sku === ALL || a.sku === sku))
    const count = (g: string) => scoped.filter(a => visibleFields(a, settings, catalog, status, g).length).length
    return { [ALL]: count(ALL), ...Object.fromEntries(TYPE_GROUPS.map(g => [String(g), count(String(g))])) } as Record<string, number>
  }, [alerts, settings, catalog, sellerId, sku, status])

  // Alerta elegida en la URL (?alerta=vendedor~sku). En escritorio, si no hay ninguna, la primera de la lista.
  const items = groups.flatMap(g => g.items)
  const picked = params.get("alerta")
  const selectedItem = items.find(i => selectionKey(i.alert) === picked) ?? (isMobile ? null : items[0] ?? null)
  const select = (item: GroupItem) => setParam({ alerta: selectionKey(item.alert) })
  const closeDetail = () => setParam({ alerta: null })

  /* ---------- Decisiones ---------- */
  const labelOf = labelOfField(catalog)
  const setField = (alert: Alert, field: AlertField, next: FieldOverride) =>
    setOverrides(prev => ({ ...prev, [fieldKey(alert, field)]: next }))

  const silence = (alert: Alert, field: AlertField, kind: "ignore" | "snooze") => {
    const previous: FieldOverride = { ignored: field.ignored, snoozedDays: field.snoozedDays }
    const label = labelOf(field)
    const days = settings.snoozeDays
    setField(alert, field, kind === "ignore" ? { ignored: true } : { snoozedDays: days })
    toast(kind === "ignore" ? fill(t.fields.ignoredToast, { field: label }) : fill(t.fields.snoozedToast, { field: label, date: formatDayMonth(addDays(days)) }), {
      description: alert.productName,
      action: { label: t.card.undo, onClick: () => setField(alert, field, previous) },
    })
  }
  const restore = (alert: Alert, field: AlertField) => {
    const previous: FieldOverride = { ignored: field.ignored, snoozedDays: field.snoozedDays }
    setField(alert, field, {})
    toast(fill(t.fields.alertAgainToast, { field: labelOf(field) }), {
      description: alert.productName,
      action: { label: t.card.undo, onClick: () => setField(alert, field, previous) },
    })
  }
  const claim = (alert: Alert) => {
    const key = alertKey(alert)
    const previous = alert.claimedBy
    const next = previous === CURRENT_USER_ID ? null : CURRENT_USER_ID
    setClaims(prev => ({ ...prev, [key]: next }))
    toast(next ? t.card.claimToast : t.card.releaseToast, {
      description: alert.productName,
      action: { label: t.card.undo, onClick: () => setClaims(prev => ({ ...prev, [key]: previous })) },
    })
  }
  const testConnection = (seller: { name: string }) => toast.error(fill(t.group.testFail, { name: seller.name }))

  /** Un mensaje por vendedor con las diferencias sin resolver de las alertas elegidas. */
  const notify = (list: Alert[]) => {
    const items = [...new Set(list.map(a => a.sellerId))].flatMap(id => {
      const seller = bySeller.get(id)
      return seller ? [buildNotice(settings, catalog, seller, list.filter(a => a.sellerId === id))] : []
    })
    setQueue(items)
    setQueueTotal(items.length)
  }
  const sent = (item: NoticeItem) => {
    setNotices(prev => ({ ...prev, ...Object.fromEntries(item.alerts.map(a => [alertKey(a), { minutesAgo: 0, by: CURRENT_USER_ID }])) }))
    setQueue(q => q.slice(1))
  }

  /* ---------- Filtros ---------- */
  const filterCount = Number(sellerId !== ALL) + Number(sku !== ALL)
  const clearFilters = () => setParam({ vendedor: null, sku: null, tipo: null })
  const filtered = filterCount > 0 || type !== ALL

  const filters = (className?: string) => (
    <>
      <FilterSelect label={t.filters.seller} value={sellerId} onChange={v => setParam({ vendedor: v })} className={className}
        options={[{ value: ALL, label: t.filters.allSellers }, ...sellers.map(s => ({ value: s.id, label: s.name }))]} />
      <FilterSelect label={t.filters.product} value={sku} onChange={v => setParam({ sku: v })} className={className}
        options={[{ value: ALL, label: t.filters.allProducts }, ...catalog.products.map(p => ({ value: p.sku, label: p.name }))]} />
    </>
  )

  const statusToggle = (
    <ToggleGroup variant="outline" spacing={0} value={[status]} aria-label={t.filters.status}
      onValueChange={v => { if (v[0]) setParam({ estado: v[0] === "silenced" ? "ignoradas" : null }) }}>
      <ToggleGroupItem value="open">{t.filters.open}</ToggleGroupItem>
      <ToggleGroupItem value="silenced">{t.filters.silenced}</ToggleGroupItem>
    </ToggleGroup>
  )

  const viewToggle = (
    <ToggleGroup variant="outline" spacing={0} value={[view]} aria-label={t.view.label}
      onValueChange={v => { if (v[0]) setParam({ vista: v[0] === "product" ? "producto" : "vendedor" }) }}>
      <ToggleGroupItem value="seller">{t.view.seller}</ToggleGroupItem>
      <ToggleGroupItem value="product">{t.view.product}</ToggleGroupItem>
    </ToggleGroup>
  )

  // Filtro de tipo como chips con contador: dice cuánto hay de cada cosa antes de filtrar (y reemplaza la leyenda).
  const typeChips = (
    <ToggleGroup variant="outline" spacing={1} value={[type]} aria-label={t.inbox.typesLabel} className="w-max"
      onValueChange={v => setParam({ tipo: v[0] ?? ALL })}>
      {[ALL, ...TYPE_GROUPS.map(String)].map(g => (
        <ToggleGroupItem key={g} value={g} className="gap-1.5 rounded-full px-3">
          {g !== ALL && <span aria-hidden="true" className={cn("size-2 rounded-full", TYPE_DOT[Number(g) as 1 | 2 | 3])} />}
          {g === ALL ? t.inbox.allTypes : catalog.groups[Number(g) as 1 | 2 | 3]}
          <span className="text-muted-foreground tabular-nums">{typeCounts[g]}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )

  const detail = selectedItem && (() => {
    const { alert, fields } = selectedItem
    const seller = bySeller.get(alert.sellerId)!
    return (
      <AlertCard
        alert={alert}
        seller={seller}
        fields={fields}
        settings={settings}
        catalog={catalog}
        users={users}
        byProduct={false}
        hideTitle
        showActions={status === "open" && unresolvedFields(alert, settings).length > 0}
        onSilence={(f, kind) => silence(alert, f, kind)}
        onRestore={f => restore(alert, f)}
        onNotify={() => notify([alert])}
        onClaim={() => claim(alert)}
      />
    )
  })()

  const summary = open.length
    ? `${plural(open.length, t.summary.products[0], t.summary.products[1])} en ${plural(affected, t.summary.inSellers[0], t.summary.inSellers[1])}`
    : t.summary.allGood

  const emptyState = (() => {
    if (filtered)
      return <EmptyState size="sm" icon={SearchX} title={t.empty.filteredTitle} description={t.empty.filteredDescription}
        action={{ label: t.empty.clear, icon: FilterX, onClick: clearFilters }} />
    if (status === "silenced")
      return <EmptyState size="sm" icon={EyeOff} title={t.empty.silencedTitle} description={t.empty.silencedDescription} />
    if (hasSilenced)
      return <EmptyState size="sm" tone="warning" icon={EyeOff} title={t.empty.allSilencedTitle} description={t.empty.allSilencedDescription}
        action={{ label: t.empty.seeSilenced, icon: EyeOff, onClick: () => setParam({ estado: "ignoradas" }) }} />
    return <EmptyState size="sm" tone="success" icon={CircleCheck} title={t.empty.allGoodTitle} description={t.empty.allGoodDescription} />
  })()

  return (
    <>
      <PageHeader title={t.title} description={summary} actions={viewToggle} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {isMobile ? (
          <>
            <Button variant="outline" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal />
              {t.filters.button}
              {filterCount > 0 && <Badge variant="neutral" className="tabular-nums">{filterCount}</Badge>}
            </Button>
            <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
              <SheetContent side="bottom" className="rounded-t-2xl" showCloseButton={false}>
                <SheetHeader><SheetTitle>{t.filters.title}</SheetTitle></SheetHeader>
                <div className="flex flex-col gap-3 px-4 [&_[data-slot=select-trigger]]:h-10 [&_[data-slot=select-trigger]]:w-full">
                  {filters("w-full")}
                </div>
                <SheetFooter className="flex-row justify-between">
                  <Button variant="ghost" onClick={clearFilters}>{t.filters.clear}</Button>
                  <SheetClose render={<Button variant="primary" />}>{t.filters.apply}</SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </>
        ) : (
          filters()
        )}
        <div className="sm:ml-auto">{statusToggle}</div>
      </div>

      <div className="mb-4 -mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">{typeChips}</div>

      {groups.length ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <AlertList
            groups={groups}
            sellers={bySeller}
            catalog={catalog}
            settings={settings}
            status={status}
            selected={selectedItem ? selectionKey(selectedItem.alert) : null}
            onSelect={select}
            onNotify={notify}
            onTestConnection={testConnection}
          />
          {/* Escritorio: el detalle acompaña el scroll de la lista. */}
          {!isMobile && (
            <aside aria-label={t.inbox.detailTitle} className="sticky top-20 flex flex-col gap-3 rounded-xl bg-panel p-4 shadow-card ring-1 ring-foreground/10">
              {selectedItem ? (
                <>
                  <AlertDetailHeader alert={selectedItem.alert} seller={bySeller.get(selectedItem.alert.sellerId)!} />
                  {detail}
                </>
              ) : (
                <NoSelection />
              )}
            </aside>
          )}
        </div>
      ) : (
        <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">{emptyState}</div>
      )}

      {/* Teléfono: el detalle en una hoja desde abajo. */}
      {isMobile && (
        <Sheet open={!!selectedItem} onOpenChange={o => { if (!o) closeDetail() }}>
          <SheetContent side="bottom" className="max-h-[90dvh] rounded-t-2xl" showCloseButton={false}>
            {selectedItem && (
              <>
                <SheetHeader className="border-b pr-14">
                  <SheetTitle>{selectedItem.alert.productName}</SheetTitle>
                  <SheetDescription>{selectedItem.alert.sku} · {bySeller.get(selectedItem.alert.sellerId)?.name}</SheetDescription>
                  <SheetClose render={<Button variant="ghost" size="icon-sm" className="absolute top-3 right-3" aria-label={t.inbox.close} />}>
                    <X />
                  </SheetClose>
                </SheetHeader>
                <div className="min-h-0 overflow-y-auto px-4 pb-4">{detail}</div>
              </>
            )}
          </SheetContent>
        </Sheet>
      )}

      <p className="mt-6 max-w-3xl text-[0.8125rem] text-muted-foreground text-pretty">{t.readOnlyNote}</p>

      <NoticeDialog queue={queue} total={queueTotal} onSent={sent} onClose={() => setQueue([])} />
    </>
  )
}
