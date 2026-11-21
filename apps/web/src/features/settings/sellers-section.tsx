import { useState } from "react"
import { Plus, Store } from "lucide-react"
import { EmptyState } from "@/components/domain/empty-state"
import { Section } from "@/components/domain/page-header"
import { Button } from "@/components/ui/button"
import { AddSellerDialog } from "./add-seller-dialog"
import { ConfirmDialog } from "./confirm-dialog"
import copy from "./copy.json"
import { KeyDialog } from "./key-dialog"
import { SellerConfigCard } from "./seller-config-card"
import { fill, type Config, type LocalSeller } from "./use-config"

const t = copy.sellers

export function SellersSection({ config }: { config: Config }) {
  const { sellers, addSeller, removeSeller, setSellerColor, setSellerLogo, setSellerPhone, saveSellerKey } = config
  const [adding, setAdding] = useState(false)
  const [keyOf, setKeyOf] = useState<LocalSeller | null>(null)
  const [removing, setRemoving] = useState<LocalSeller | null>(null)

  return (
    <Section
      title={t.title}
      description={t.description}
      actions={
        <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
          <Plus data-icon="inline-start" />
          {t.add}
        </Button>
      }
    >
      {sellers.length ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {sellers.map(seller => (
            <SellerConfigCard
              key={seller.id}
              seller={seller}
              all={sellers}
              onColor={series => setSellerColor(seller, series)}
              onLogo={logo => setSellerLogo(seller, logo)}
              onPhone={phone => setSellerPhone(seller, phone)}
              onChangeKey={() => setKeyOf(seller)}
              onRemove={() => setRemoving(seller)}
            />
          ))}
        </div>
      ) : (
        <EmptyState icon={Store} title={t.empty.title} description={t.empty.description} action={{ label: t.add, icon: Plus, onClick: () => setAdding(true) }} />
      )}

      <AddSellerDialog open={adding} sellers={sellers} onClose={() => setAdding(false)} onAdd={addSeller} />
      <KeyDialog seller={keyOf} onClose={() => setKeyOf(null)} onSave={saveSellerKey} />
      <ConfirmDialog
        content={removing && { title: fill(copy.removeDialog.title, { name: removing.name }), description: copy.removeDialog.description, confirm: copy.removeDialog.confirm }}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && removeSeller(removing)}
      />
    </Section>
  )
}
