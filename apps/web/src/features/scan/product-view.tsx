// Consultar: cuánto hay de un artículo y qué se puede hacer con él; y qué hacer con un código que nadie cargó.
import { useState } from "react"
import { Link } from "react-router"
import { FileText, Plus, Tag } from "lucide-react"
import { getProducts, getStores, mutate, useData, type DocumentType, type Product } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { VariantBadges } from "@/features/catalog/variants"
import { searchProducts } from "@/features/stock/stock-utils"
import { DOCUMENT_ICONS } from "@/lib/document-icons"
import { fill } from "@/lib/format"
import { stockOf } from "@/lib/stock"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { CloseButton, StoreSelect, type Say } from "./parts"
import { can } from "@/lib/permissions"

const t = copy.consult
const MAX_MATCHES = 6

export function ProductView({ product, storeId, onStore, onAction, onLabel, onClose }: {
  product: Product
  storeId: string
  onStore: (id: string) => void
  /** Empieza (o sigue) una lista con este artículo. */
  onAction: (type: DocumentType) => void
  onLabel: () => void
  onClose: () => void
}) {
  const stores = useData(getStores).filter(s => s.active)
  const { onHand, reserved, available } = stockOf(product, storeId)
  const others = stores.filter(s => s.id !== storeId)
  const action = "h-auto min-h-16 flex-col gap-1 py-2 text-[0.8125rem] [&_svg:not([class*='size-'])]:size-5"

  return (
    <ContentCard
      title={<span className="text-base text-pretty">{product.name}</span>}
      description={<>{product.sku} {!product.active && <Badge variant="neutral">{t.inactive}</Badge>}</>}
      headerAction={<CloseButton onClick={onClose} />}
      bodyClassName="max-h-none"
    >
      <StoreSelect label={t.myStore} value={storeId} stores={stores} onChange={onStore} className="w-full" />
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {([[t.available, available], [t.onHand, onHand], [t.reserved, reserved]] as const).map(([label, value], i) => (
          <div key={label} className={cn("flex flex-col-reverse rounded-lg py-2", i === 0 && (available > 0 ? "bg-accept-soft text-accept-ink" : "bg-delete-soft text-delete-ink"))}>
            <dt className={cn("text-[0.8125rem]", i > 0 && "text-muted-foreground")}>{label}</dt>
            <dd className="text-2xl font-semibold tracking-tight">{value < 0 ? `−${-value}` : value}</dd>
          </div>
        ))}
      </dl>

      {product.variants.length > 0 && <div className="mt-3"><VariantBadges product={product} storeId={storeId} /></div>}

      <div className="mt-3 grid grid-cols-3 gap-2">
        {can("documents", "edit") && (Object.keys(DOCUMENT_ICONS) as DocumentType[]).map(type => {
          const Icon = DOCUMENT_ICONS[type]
          return <Button key={type} variant="secondary" className={action} onClick={() => onAction(type)}><Icon />{copy.modes[type]}</Button>
        })}
        {can("stock") && <Button variant="secondary" className={action} nativeButton={false} render={<Link to={`/stock?articulo=${encodeURIComponent(product.sku)}`} />}><FileText />{t.details}</Button>}
        <Button variant="secondary" className={action} onClick={onLabel}><Tag />{t.label}</Button>
      </div>

      {others.length > 0 && (
        <>
          <h3 className="mt-4 text-[0.8125rem] text-muted-foreground">{t.others}</h3>
          <ul className="divide-y">
            {others.map(store => {
              const there = stockOf(product, store.id).available
              return (
                <li key={store.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="truncate">{store.name}</span>
                  <span className={cn("text-base font-semibold", there <= 0 && "text-muted-foreground")}>{Math.max(0, there)}</span>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </ContentCard>
  )
}

export function UnknownCode({ code, onCreate, onAssigned, onClose, say }: { code: string; onCreate: () => void; onAssigned: (product: Product) => void; onClose: () => void; say: Say }) {
  const products = useData(getProducts)
  const [query, setQuery] = useState("")
  const [saving, setSaving] = useState(false)
  const candidates = products.filter(p => !p.barcode && p.active)
  const matches = searchProducts(candidates, query)

  const setBarcode = (sku: string, barcode: string | null) => mutate<Product>("PATCH", `/products/${encodeURIComponent(sku)}`, { barcode })
  const assign = async (product: Product) => {
    setSaving(true)
    try {
      onAssigned(await setBarcode(product.sku, code))
      toast.success(fill(copy.unknown.assigned, { name: product.name }), {
        action: { label: copy.unknown.undo, onClick: () => void setBarcode(product.sku, null).catch((e: Error) => toast.error(e.message)) },
      })
    } catch (error) {
      say(false, (error as Error).message)
    }
    setSaving(false)
  }

  return (
    <ContentCard title={copy.unknown.title} description={<span className="font-mono break-all">{code}</span>} headerAction={<CloseButton onClick={onClose} />} bodyClassName="max-h-none">
      {!can("stock", "edit") && <p className="text-[0.8125rem] text-muted-foreground">{copy.unknown.noPermission}</p>}
      {can("stock", "edit") && (
        <Button variant="primary" className="h-12 w-full text-base" onClick={onCreate}>
          <Plus />{copy.unknown.create}
        </Button>
      )}
      {can("stock", "edit") && candidates.length > 0 && (
        <>
          <p className="mt-4 mb-2 text-[0.8125rem] text-muted-foreground">{copy.unknown.assign}</p>
          <Input value={query} onChange={e => setQuery(e.target.value)} placeholder={copy.unknown.search} aria-label={copy.unknown.search} className="h-11 md:text-base" />
          <ul className="mt-1 divide-y">
            {matches.slice(0, MAX_MATCHES).map(product => (
              <li key={product.sku}>
                <button type="button" disabled={saving} className="flex min-h-13 w-full flex-col justify-center rounded-lg py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50" onClick={() => assign(product)}>
                  <span className="font-medium">{product.name}</span>
                  <span className="text-[0.8125rem] text-muted-foreground">{product.sku}</span>
                </button>
              </li>
            ))}
          </ul>
          {matches.length === 0 && <p className="py-3 text-muted-foreground">{copy.unknown.noMatch}</p>}
        </>
      )}
    </ContentCard>
  )
}
