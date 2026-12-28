import { useState } from "react"
import { Link2, Users } from "lucide-react"
import { getPedixInbox, getPedixLinks, getSellers, mutate, type PedixProductLink, type Seller, useData } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { SellerAvatar } from "@/components/domain/seller-avatar"
import { TextField } from "@/components/domain/text-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { fill } from "@/lib/format"
import { can } from "@/lib/permissions"
import { isAdmin } from "@/lib/session"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { FormDialog } from "./form-dialog"
import { ItemRow, ListCard } from "./item-list"
import { PedixTestCard } from "./pedix-test"

const t = copy.pedix

/** Qué vendedor recibe los pedidos de cada cuenta de Pedix: una fila por vendedor, un solo dato. */
export function PedixSection() {
  const sellers = useData(getSellers)
  const inbox = useData(getPedixInbox)
  const links = useData(getPedixLinks)
  const editable = can("sellers", "edit")
  const [editing, setEditing] = useState<Seller | null>(null)

  return (
    <div className="flex flex-col gap-4">
      <ListCard title={t.title} description={t.description}>
        {sellers.length ? (
          <ul className="divide-y">
            {sellers.map(seller => (
              <ItemRow
                key={seller.id}
                leading={<SellerAvatar seller={seller} />}
                name={seller.name}
                badge={seller.pedixEstablishmentId ? <Badge variant="success">{t.linked}</Badge> : <Badge variant="neutral">{t.unlinked}</Badge>}
                detail={seller.pedixEstablishmentId ?? t.noAccount}
                onEdit={editable ? () => setEditing(seller) : undefined}
              />
            ))}
          </ul>
        ) : (
          <EmptyState size="sm" icon={Users} title={t.empty} description={t.emptyDescription} action={{ label: t.goToSellers, to: "?seccion=vendedores" }} />
        )}
      </ListCard>
      {isAdmin() && <PedixTestCard sellers={sellers} />}
      {links.length > 0 && <LinksCard links={links} sellers={sellers} />}
      {editing && <AccountDialog seller={editing} detected={inbox.accounts} onClosed={() => setEditing(null)} />}
    </div>
  )
}

function AccountDialog({ seller, detected, onClosed }: { seller: Seller; detected: string[]; onClosed: () => void }) {
  const [account, setAccount] = useState(seller.pedixEstablishmentId ?? "")
  const save = async () => {
    await mutate("PATCH", `/sellers/${seller.id}`, { pedixEstablishmentId: account })
  }

  return (
    <FormDialog title={fill(t.dialogTitle, seller)} onSubmit={save} onClosed={onClosed}>
      <TextField
        name="pedixEstablishmentId"
        label={t.field}
        hint={t.fieldHint}
        value={account}
        onChange={e => setAccount(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={200}
      />
      {detected.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-[0.8125rem] text-muted-foreground">{t.detected}</p>
          {detected.map(id => (
            <Button key={id} type="button" variant="outline" className="justify-start max-md:h-11" aria-pressed={id === account.trim()} onClick={() => setAccount(id)}>
              <Link2 />
              <span className="truncate">{id}</span>
            </Button>
          ))}
        </div>
      )}
    </FormDialog>
  )
}

function LinksCard({ links, sellers }: { links: PedixProductLink[]; sellers: Seller[] }) {
  const [removing, setRemoving] = useState(false)
  const remove = async ({ establishmentId, productId, presentation }: PedixProductLink) => {
    setRemoving(true)
    try {
      await mutate("POST", "/pedix/links/remove", { establishmentId, productId, presentation })
      toast.success(t.unlinkDone)
    } catch (e) {
      toast.error((e as Error).message)
    }
    setRemoving(false)
  }

  return (
    <ListCard title={t.links} description={t.linksDescription}>
      <ul className="divide-y">
        {links.map(link => (
          <ItemRow
            key={JSON.stringify([link.establishmentId, link.productId, link.presentation])}
            leading={<Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            name={link.name}
            detail={`${link.sku} · ${sellers.find(s => s.id === link.sellerId)?.name ?? t.noSeller}`}
            actions={can("orders", "edit") && (
              <Button variant="outline" disabled={removing} aria-label={fill(t.unlinkLabel, link)} onClick={() => remove(link)}>{t.unlink}</Button>
            )}
          />
        ))}
      </ul>
    </ListCard>
  )
}
