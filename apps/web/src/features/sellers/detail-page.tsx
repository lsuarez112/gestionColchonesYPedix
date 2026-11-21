import { useOrders } from "@/lib/order-edits"
import { Link, useLocation, useNavigate, useParams } from "react-router"
import { Clock, Download, ExternalLink, MessageCircle, TriangleAlert, UserX } from "lucide-react"
import { getAccount, getAlerts, getCatalog, getSellers, useData } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { SellerAvatar } from "@/components/domain/seller-avatar"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SmoothTab } from "@/components/kokonutui/smooth-tab"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import labels from "@/data/labels.json"
import { navItemForPath } from "@/components/layout/navigation"
import { formatLastRead, timeAgo, whatsappUrl } from "@/lib/format"
import { pendingOrders, type Period } from "@/lib/metrics"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { ActivityTab } from "./activity-tab"
import { CatalogTab } from "./catalog-tab"
import copy from "./copy.json"
import { OrdersTab } from "./orders-tab"
import { OverviewTab } from "./overview-tab"
import { fill, PERIODS, sellerAlerts, usePeriod } from "./sellers-data"
import { StoreTab } from "./store-tab"

const TABS = ["resumen", "pedidos", "catalogo", "actividad", "tienda"] as const
type Tab = (typeof TABS)[number]

/** Ficha de un vendedor: cabecera con contacto y accesos, y el tab en la URL (/vendedores/:id/:tab). */
export default function Page() {
  const { sellerId, tab: tabParam } = useParams()
  const sellers = useData(getSellers)
  const orders = useOrders()
  const alerts = useData(getAlerts)
  const catalog = useData(getCatalog)
  const account = useData(getAccount)
  const [period, setPeriod] = usePeriod()
  const navigate = useNavigate()
  const { search } = useLocation()

  const seller = sellers.find(s => s.id === sellerId)
  if (!seller)
    // Mismo formato que las pantallas pendientes: encabezado y el vacío dentro de una tarjeta.
    return (
      <>
        <PageHeader title={navItemForPath("/vendedores")?.title ?? ""} />
        <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
          <EmptyState
            icon={UserX}
            title={copy.notFound.title}
            description={copy.notFound.description}
            action={{ label: copy.notFound.action, to: "/vendedores" }}
          />
        </div>
      </>
    )

  const t = copy.detail
  const settings = account.settings
  const tab: Tab = TABS.find(x => x === tabParam) ?? "resumen"
  const ok = seller.connection === "ok"
  const when = formatLastRead(seller.minutesSinceRead)
  const contact = seller.contactName.split(" ")[0]
  const ownAlerts = sellerAlerts(alerts, settings, seller.id)
  const pending = pendingOrders(orders).filter(o => o.sellerId === seller.id).length
  const showPeriod = tab === "resumen" || tab === "pedidos"

  const goTo = (next: Tab) => navigate({ pathname: `/vendedores/${seller.id}${next === "resumen" ? "" : `/${next}`}`, search })

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <SellerAvatar seller={seller} className="size-10" />
            <span className="min-w-0">{seller.name}</span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>{seller.zone}</span>
            {seller.contactName && (
              <a
                href={whatsappUrl(seller.phone, "")}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={fill(t.contact, { name: seller.contactName })}
                className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" />
                {seller.contactName}
              </a>
            )}
            <span className={cn("inline-flex items-center gap-1", !ok && "font-medium text-delete-ink")}>
              <Clock className="size-3.5" aria-hidden="true" />
              {ok ? fill(t.lastRead, { when: timeAgo(seller.minutesSinceRead) }) : fill(t.noData, { when })}
            </span>
          </span>
        }
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => toast(t.exportToast, { description: fill(t.exportToastDescription, { name: seller.name }) })}
            >
              <Download />
              {t.export}
            </Button>
            <Button variant="outline" nativeButton={false} render={<a href={seller.storeUrl} target="_blank" rel="noopener noreferrer" />}>
              {t.openStore}
              <ExternalLink data-icon="inline-end" />
            </Button>
            <Button variant="primary" nativeButton={false} render={<a href={seller.adminUrl} target="_blank" rel="noopener noreferrer" />}>
              {t.openAdmin}
              <ExternalLink data-icon="inline-end" />
            </Button>
          </>
        }
      />

      {!ok && (
        <Alert variant="destructive" className="mb-4 border-delete/30 bg-delete-soft/40 px-4 py-3">
          <TriangleAlert />
          <AlertTitle>{t.offline.title}</AlertTitle>
          <AlertDescription>
            <p>{fill(t.offline.body, { reason: labels.offlineReason, when })}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={() => toast.error(fill(t.offline.testResult, { name: seller.name, reason: labels.offlineReason }))}>
                {t.offline.test}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                nativeButton={false}
                render={<a href={whatsappUrl(seller.phone, fill(t.offline.newKeyMessage, { contact, when }))} target="_blank" rel="noopener noreferrer" />}
              >
                <MessageCircle />
                {t.offline.newKey}
              </Button>
              <Button variant="link" size="sm" nativeButton={false} render={<Link to="/configuracion" />}>
                {t.offline.settings}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <SmoothTab
        label={t.tabsLabel}
        value={tab}
        onChange={v => goTo(v as Tab)}
        aside={
          showPeriod && (
            <ToggleGroup variant="outline" spacing={0} value={[period]} onValueChange={v => { if (v[0]) setPeriod(v[0] as Period) }} aria-label={t.periodLabel}>
              {PERIODS.map(p => <ToggleGroupItem key={p} value={p}>{labels.period[p]}</ToggleGroupItem>)}
            </ToggleGroup>
          )
        }
        items={[
          {
            id: "resumen",
            title: t.tabs.resumen,
            content: <OverviewTab seller={seller} orders={orders} alerts={alerts} settings={settings} catalog={catalog} period={period} />,
          },
          {
            id: "pedidos",
            title: t.tabs.pedidos,
            badge: pending > 0 && <Badge variant="neutral" className="tabular-nums">{pending}</Badge>,
            content: <OrdersTab seller={seller} orders={orders} sellers={sellers} settings={settings} period={period} />,
          },
          {
            id: "catalogo",
            title: t.tabs.catalogo,
            badge: ownAlerts.length > 0 && <Badge variant="warning" className="tabular-nums">{ownAlerts.length}</Badge>,
            content: <CatalogTab seller={seller} alerts={alerts} catalog={catalog} settings={settings} ownAlerts={ownAlerts} />,
          },
          { id: "actividad", title: t.tabs.actividad, content: <ActivityTab seller={seller} account={account} /> },
          { id: "tienda", title: t.tabs.tienda, content: <StoreTab seller={seller} /> },
        ]}
      />
    </>
  )
}
