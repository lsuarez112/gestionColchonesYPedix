import { useState } from "react"
import { Link2, Plus } from "lucide-react"
import { getOrders, getPaymentLinks, useData } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { Button } from "@/components/ui/button"
import { PanelDialog, PanelHeader } from "@/features/stock/panel-dialog"
import { can } from "@/lib/permissions"
import copy from "./copy.json"
import { LinkForm } from "./link-form"
import { LinkList } from "./link-list"

export default function Page() {
  const links = useData(getPaymentLinks)
  const orders = useData(getOrders)
  const [creating, setCreating] = useState(false)
  const close = () => setCreating(false)

  return (
    <div>
      <PageHeader
        title={copy.title}
        description={copy.description}
        actions={can("payments", "edit") && <Button variant="primary" className="max-md:h-11" onClick={() => setCreating(true)}><Plus />{copy.new}</Button>}
      />
      <ContentCard title={copy.list} description={copy.listDescription} bodyClassName="max-h-none">
        {links.length
          ? <LinkList links={links} phoneOf={link => orders.find(o => o.id === link.orderId)?.customerPhone} showOrder />
          : <EmptyState size="sm" icon={Link2} title={copy.empty} description={copy.emptyDescription} />}
      </ContentCard>
      <PanelDialog onClose={close}>
        {creating && (
          <>
            <PanelHeader title={copy.newTitle} />
            <LinkForm onBack={close} />
          </>
        )}
      </PanelDialog>
    </div>
  )
}
