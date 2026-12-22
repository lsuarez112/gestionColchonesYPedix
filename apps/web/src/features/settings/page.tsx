import { useSearchParams } from "react-router"
import { PageHeader } from "@/components/domain/page-header"
import { SmoothTab } from "@/components/kokonutui/smooth-tab"
import paymentsCopy from "@/features/payments/copy.json"
import { can } from "@/lib/permissions"
import { isAdmin } from "@/lib/session"
import { AccountSection } from "./account-section"
import copy from "./copy.json"
import { PedixSection } from "./pedix-section"
import { PlansSection } from "./plans-section"
import { SellersSection } from "./sellers-section"
import { StoresSection } from "./stores-section"
import { UsersSection } from "./users-section"

export default function Page() {
  const [params, setParams] = useSearchParams()
  // `id` es el valor de `?seccion=` (en español, lo ve el usuario). Si no hay o no existe, se abre la primera.
  const items = [
    ...(isAdmin() ? [{ id: "usuarios", title: copy.users.tab, content: <UsersSection /> }] : []),
    { id: "tiendas", title: copy.stores.tab, content: <StoresSection /> },
    { id: "vendedores", title: copy.sellers.tab, content: <SellersSection /> },
    { id: "pedix", title: copy.pedix.tab, content: <PedixSection /> },
    ...(can("orders") ? [{ id: "cobros", title: paymentsCopy.plans.tab, content: <PlansSection /> }] : []),
    { id: "cuenta", title: copy.account.tab, content: <AccountSection /> },
  ]

  return (
    <div>
      <PageHeader title={copy.title} description={copy.description} />
      <SmoothTab
        label={copy.sectionsLabel}
        value={params.get("seccion") ?? items[0].id}
        onChange={id => setParams({ seccion: id }, { replace: true })}
        items={items}
      />
    </div>
  )
}
