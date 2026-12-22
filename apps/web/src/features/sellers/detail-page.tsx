import { Link, useLocation, useNavigate, useParams } from "react-router"
import { Clock, Download, ExternalLink, Store, TriangleAlert, UserX } from "lucide-react"
import { RollingNumber } from "@/components/domain/rolling-number"
import { WhatsAppIcon } from "@/components/domain/whatsapp-icon"
import { getAccount, getOrders, getSellers, getStores, useData } from "@/api"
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
import { fill, formatLastRead, whatsappUrl } from "@/lib/format"
import { pendingOrders, type Period } from "@/lib/metrics"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { OrdersTab } from "./orders-tab"
import { OverviewTab } from "./overview-tab"
import { PERIODS, storeNames, usePeriod } from "./sellers-data"
import { StoreTab } from "./store-tab"

const TABS = ["resumen", "pedidos", "tienda"] as const
type Tab = (typeof TABS)[number]

/** Ficha de un vendedor: cabecera con contacto y accesos, y el tab en la URL (/vendedores/:id/:tab). */
export default function Page() {
  const { sellerId, tab: tabParam } = useParams()
  const sellers = useData(getSellers)
  const orders = useData(getOrders)
  const stores = useData(getStores)
  const { settings } = useData(getAccount)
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
  const tab: Tab = TABS.find(x => x === tabParam && (x !== "tienda" || seller.storeUrl)) ?? "resumen"
  const ok = seller.connection === "ok"
  const when = formatLastRead(seller.minutesSinceRead)
  const contact = seller.contactName.split(" ")[0]
  const pending = pendingOrders(orders).filter(o => o.sellerId === seller.id).length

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
            {seller.zone && <span>{seller.zone}</span>}
            <span className="inline-flex items-center gap-1">
              <Store className="size-3.5 shrink-0" aria-hidden="true" />
              {fill(t.stores, { stores: storeNames(seller, stores) })}
            </span>
            {seller.contactName && seller.phone && (
              <a
                href={whatsappUrl(seller.phone, "")}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={fill(t.contact, { name: seller.contactName })}
                className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline"
              >
                <WhatsAppIcon className="size-3.5" />
                {seller.contactName}
              </a>
            )}
            {!ok && (
              <span className="inline-flex items-center gap-1 font-medium text-delete-ink">
                <Clock className="size-3.5" aria-hidden="true" />
                {fill(t.noData, { when })}
              </span>
            )}
          </span>
        }
        actions={
          <>
            <Button variant="outline" className="max-md:h-11" nativeButton={false} render={<Link to="/reportes?exportar=1" />}>
              <Download />
              {t.export}
            </Button>
            {seller.storeUrl && (
              <Button variant="outline" className="max-md:h-11" nativeButton={false} render={<a href={seller.storeUrl} target="_blank" rel="noopener noreferrer" />}>
                {t.openStore}
                <ExternalLink data-icon="inline-end" />
              </Button>
            )}
            {seller.adminUrl && (
              <Button variant="outline" className="max-md:h-11" nativeButton={false} render={<a href={seller.adminUrl} target="_blank" rel="noopener noreferrer" />}>
                {t.openAdmin}
                <ExternalLink data-icon="inline-end" />
              </Button>
            )}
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
                variant="ghost" className="text-whatsapp hover:text-whatsapp"
                size="sm"
                nativeButton={false}
                render={<a href={whatsappUrl(seller.phone, fill(t.offline.newKeyMessage, { contact, when }))} target="_blank" rel="noopener noreferrer" />}
              >
                <WhatsAppIcon />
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
          tab !== "tienda" && (
            <ToggleGroup variant="outline" spacing={0} value={[period]} onValueChange={v => { if (v[0]) setPeriod(v[0] as Period) }} aria-label={t.periodLabel}>
              {PERIODS.map(p => <ToggleGroupItem key={p} value={p} className="max-md:h-11">{labels.period[p]}</ToggleGroupItem>)}
            </ToggleGroup>
          )
        }
        items={[
          {
            id: "resumen",
            title: t.tabs.resumen,
            content: <OverviewTab seller={seller} orders={orders} settings={settings} period={period} />,
          },
          {
            id: "pedidos",
            title: t.tabs.pedidos,
            badge: pending > 0 && <Badge variant="neutral"><RollingNumber value={pending} /></Badge>,
            content: <OrdersTab seller={seller} orders={orders} sellers={sellers} settings={settings} period={period} />,
          },
          ...(seller.storeUrl ? [{ id: "tienda", title: t.tabs.tienda, content: <StoreTab seller={seller} /> }] : []),
        ]}
      />
    </>
  )
}
