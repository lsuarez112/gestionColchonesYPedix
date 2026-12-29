// Vincular los productos que llegaron de Pedix y no están en el gestor (/pedidos/vincular). Se puede guardar de a partes:
// los pedidos que quedan completos se crean solos, y el resto sigue acá.
import { useState } from "react"
import { Link, Navigate, useNavigate } from "react-router"
import { ArrowLeft, CircleCheck, Plus } from "lucide-react"
import { getPedixInbox, getProducts, getSellers, mutate, type Product, type ProductVariant, useData } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { Button } from "@/components/ui/button"
import { FormError } from "@/features/stock/panel-dialog"
import { fill, plural } from "@/lib/format"
import { markOwnOrder } from "@/lib/orders"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { type MissingProduct, missingProducts } from "./missing-products"
import { TOUCH, useSave } from "./order-utils"
import { ProductPicker } from "./product-picker"

const t = copy.pedix.link
/** Números de pedido que se nombran en cada producto. */
const ORDERS_SHOWN = 3

type Choice = { product: Product; variant?: ProductVariant }

export default function Page() {
  const missing = missingProducts(useData(getPedixInbox).orders)
  const products = useData(getProducts)
  const sellers = useData(getSellers)
  const navigate = useNavigate()
  const [chosen, setChosen] = useState<Record<string, Choice | undefined>>({})
  const { saving, error, save } = useSave()

  if (!can("orders", "edit")) return <Navigate to="/pedidos" replace />

  // Uno que ya vinculó otra persona no está más en la lista: su elección no se manda.
  const ready = missing.flatMap(m => {
    const choice = chosen[m.key]
    return choice ? [{ establishmentId: m.establishmentId, productId: m.productId, presentation: m.presentation, sku: choice.product.sku, variantId: choice.variant?.id ?? null }] : []
  })
  const submit = async () => {
    const result = await save(() => mutate<{ imported: string[] }>("POST", "/pedix/links", { links: ready }))
    if (!result) return
    for (const number of result.imported) markOwnOrder(number)
    toast.success(plural(ready.length, ...(t.linked as [string, string])), {
      description: result.imported.length ? fill(t.created[result.imported.length === 1 ? 0 : 1], { numbers: result.imported.join(", ") }) : t.noneCreated,
    })
    if (ready.length === missing.length) navigate("/pedidos", { replace: true })
  }

  return (
    <div className={TOUCH}>
      <Button variant="link" className="mb-1 h-11 px-0" nativeButton={false} render={<Link to="/pedidos" />}>
        <ArrowLeft />{t.back}
      </Button>
      <PageHeader
        title={t.title}
        description={t.description}
        className="mb-4 max-md:flex-col max-md:items-stretch"
        actions={missing.length > 0 && can("stock", "edit") && (
          <Button variant="outline" nativeButton={false} render={<Link to="/stock?nuevo=1" />}><Plus />{t.newProduct}</Button>
        )}
      />

      {missing.length === 0 ? (
        <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
          <EmptyState icon={CircleCheck} title={t.empty} description={t.emptyDescription} action={{ label: t.back, to: "/pedidos" }} />
        </div>
      ) : (
        <>
          {/* A la vista mientras se recorre la lista, como el total al cargar un pedido. */}
          <div className="sticky top-[calc(3.75rem+env(safe-area-inset-top))] z-10 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-surface-2 px-4 py-3 shadow-raised ring-1 ring-foreground/10 sm:px-5 md:top-18">
            {error && <div className="w-full"><FormError>{error}</FormError></div>}
            <p role="status" className="mr-auto text-sm tabular-nums">{fill(t.progress, { ready: ready.length, total: missing.length })}</p>
            <Button variant="primary" className="px-4" disabled={saving || !ready.length} onClick={() => void submit()}>{saving ? t.saving : t.save}</Button>
          </div>
          <ul className="divide-y rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
            {missing.map(item => (
              <Row
                key={item.key}
                item={item}
                seller={sellers.find(s => s.id === item.sellerId)?.name ?? t.noSeller}
                products={products}
                choice={chosen[item.key]}
                onChoose={choice => setChosen(now => ({ ...now, [item.key]: choice }))}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function Row({ item, seller, products, choice, onChoose }: { item: MissingProduct; seller: string; products: Product[]; choice: Choice | undefined; onChoose: (choice: Choice | undefined) => void }) {
  const more = item.orders.length - ORDERS_SHOWN
  return (
    <li role="group" aria-label={item.name} className="grid gap-x-6 gap-y-3 px-4 py-4 sm:px-5 md:grid-cols-2 md:items-center">
      <div className="min-w-0">
        <p className="text-sm font-medium wrap-anywhere">{item.name}</p>
        <p className="text-[0.8125rem] text-pretty text-muted-foreground tabular-nums">
          {[
            plural(item.quantity, ...(t.units as [string, string])),
            `${t.orders[item.orders.length === 1 ? 0 : 1]} ${item.orders.slice(0, ORDERS_SHOWN).join(", ")}${more > 0 ? ` ${fill(t.more, { count: more })}` : ""}`,
            seller,
          ].join(" · ")}
        </p>
      </div>
      {choice ? (
        <div className="flex min-h-10 items-center gap-3 rounded-lg bg-muted/60 py-0.5 pr-1 pl-3 text-sm">
          <span className="min-w-0 flex-1 wrap-anywhere">
            {choice.product.name}{choice.variant && ` · ${choice.variant.name}`} <span className="font-mono text-xs text-muted-foreground">{choice.product.sku}</span>
          </span>
          <Button variant="ghost" onClick={() => onChoose(undefined)}>{t.change}</Button>
        </div>
      ) : (
        <ProductPicker single products={products} available={() => null} invalid={false} onAdd={(product, variant) => { onChoose({ product, variant }); return 1 }} />
      )}
    </li>
  )
}
