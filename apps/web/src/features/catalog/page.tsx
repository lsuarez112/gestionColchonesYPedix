import { useMemo, useState, type ReactNode } from "react"
import { Link, useSearchParams } from "react-router"
import { Boxes, PackagePlus, Pencil, Plus, SearchX, Shapes } from "lucide-react"
import { getCategories, getProducts, useData, useDataRefresh, type Category, type Product } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { Choice } from "@/components/domain/form-fields"
import { PageHeader } from "@/components/domain/page-header"
import { SearchField } from "@/components/domain/search-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PanelBlock, PanelBody, PanelDialog, PanelFooter, PanelHeader } from "@/features/stock/panel-dialog"
import { ProductForm } from "@/features/stock/product-form"
import { searchProducts } from "@/features/stock/stock-utils"
import { useIsMobile } from "@/hooks/use-mobile"
import { useScrollPages } from "@/hooks/use-scroll-pages"
import { findProduct } from "@/lib/codes"
import { fill, formatCurrency, plural } from "@/lib/format"
import { can, canSeePrices } from "@/lib/permissions"
import { stockOf } from "@/lib/stock"
import { cn } from "@/lib/utils"
import { CategoriesPanel } from "./categories"
import copy from "./copy.json"
import { ProductPhoto } from "./product-photo"

const ALL = "all"
const NONE = "none"

export default function Page() {
  const products = useData(getProducts)
  const categories = useData(getCategories)
  const { refreshing } = useDataRefresh()
  const isMobile = useIsMobile()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState(ALL)
  const [editing, setEditing] = useState(false)
  const [managing, setManaging] = useState(false)
  /** Recién guardado: se muestra aunque la lista todavía se esté releyendo. */
  const [saved, setSaved] = useState<Product | null>(null)

  const canEdit = can("stock", "edit")
  // La categoría elegida pudo borrarse recién.
  const filter = category === NONE || categories.some(c => String(c.id) === category) ? category : ALL
  const visible = useMemo(() => {
    const inCategory = products.filter(p => filter === ALL || (filter === NONE ? p.categoryId === null : String(p.categoryId) === filter))
    // Buscando, aparece también lo dado de baja.
    return searchProducts(query.trim() ? inCategory : inCategory.filter(p => p.active), query)
  }, [products, filter, query])
  const categoryName = (p: Product) => categories.find(c => c.id === p.categoryId)?.name

  // El detalle vive en la URL: ?articulo=SKU. Alta: ?nuevo=1.
  const code = params.get("articulo")
  const opened = code ? (findProduct(products, code) ?? (saved?.sku === code ? saved : undefined)) : undefined
  const close = () => {
    setEditing(false)
    setManaging(false)
    setParams({}, { replace: true })
  }
  const creating = params.has("nuevo") && canEdit
  const create = () => setParams({ nuevo: "1" })

  const panel = managing ? (
    <CategoriesPanel />
  ) : creating ? (
    <ProductForm onDone={product => { setSaved(product); setParams({ articulo: product.sku }, { replace: true }) }} onCancel={close} />
  ) : opened && editing ? (
    <ProductForm key={opened.sku} product={opened} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />
  ) : opened ? (
    <Detail key={opened.sku} product={opened} category={categoryName(opened)} onEdit={() => setEditing(true)} />
  ) : code && !refreshing ? (
    <PanelHeader title={fill(copy.detail.notFound, { code })} />
  ) : null
  const dialog = <PanelDialog wide={!managing && (creating || !!opened)} onClose={close}>{panel}</PanelDialog>

  if (!products.length) {
    return (
      <>
        <PageHeader title={copy.title} />
        <EmptyState icon={PackagePlus} title={copy.empty.firstTitle} description={copy.empty.firstDescription} action={canEdit ? { label: copy.new, icon: Plus, onClick: create } : undefined} />
        {dialog}
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={copy.title}
        description={plural(visible.length, copy.products[0], copy.products[1])}
        actions={canEdit && (
          <>
            <Button variant="outline" className="h-11 md:h-8" onClick={() => setManaging(true)}><Shapes />{copy.categories.title}</Button>
            <Button variant="primary" className="h-11 md:h-8" onClick={create}><Plus />{isMobile ? copy.newShort : copy.new}</Button>
          </>
        )}
      />
      <div className="mb-4 flex flex-col gap-2 md:flex-row">
        <SearchField label={copy.search} value={query} onChange={setQuery} className="md:w-64" />
        {categories.length > 0 && (
          <Choice
            label={copy.category}
            value={filter}
            onChange={setCategory}
            options={[{ value: ALL, label: copy.allCategories }, ...categories.map(c => ({ value: String(c.id), label: c.name })), { value: NONE, label: copy.noCategory }]}
            className="w-full data-[size=default]:h-11 md:w-fit md:data-[size=default]:h-8"
          />
        )}
      </div>
      <Grid
        // Al cambiar el filtro vuelve a la primera tanda.
        key={`${filter} ${query}`}
        products={visible}
        categories={categories}
        onOpen={product => setParams({ articulo: product.sku })}
        empty={<EmptyState size="sm" icon={SearchX} title={copy.empty.title} description={copy.empty.description} action={{ label: copy.empty.clear, onClick: () => { setCategory(ALL); setQuery("") } }} />}
      />
      {dialog}
    </>
  )
}

function Grid({ products, categories, onOpen, empty }: { products: Product[]; categories: Category[]; onOpen: (product: Product) => void; empty: ReactNode }) {
  const [shown, more] = useScrollPages(products)
  const names = new Map(categories.map(c => [c.id, c.name]))
  const prices = canSeePrices()
  if (!products.length) return <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">{empty}</div>
  return (
    <div className="relative">
      <ul aria-label={copy.title} className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 2xl:grid-cols-5">
        {shown.map(product => (
          <li key={product.sku}>
            <button
              type="button"
              onClick={() => onOpen(product)}
              aria-label={fill(copy.open, product)}
              className="flex h-full w-full flex-col overflow-hidden rounded-xl bg-panel text-left shadow-card ring-1 ring-foreground/10 transition-shadow outline-none hover:ring-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ProductPhoto id={product.photos[0]} className="aspect-square w-full" />
              <span className="flex w-full flex-1 flex-col gap-1 p-3">
                <span className="line-clamp-2 text-sm leading-snug font-medium">{product.name}</span>
                <span className="truncate font-mono text-xs text-muted-foreground">{product.sku}</span>
                <span className="truncate text-xs text-muted-foreground">{names.get(product.categoryId ?? 0) ?? copy.noCategory}</span>
                {!product.active && <Badge variant="neutral">{copy.inactive}</Badge>}
                {prices && <span className="mt-auto pt-1 font-semibold tabular-nums">{formatCurrency(product.price ?? 0)}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {more}
    </div>
  )
}

function Detail({ product, category, onEdit }: { product: Product; category?: string; onEdit: () => void }) {
  const t = copy.detail
  const [selected, setSelected] = useState(0)
  const current = Math.min(selected, Math.max(0, product.photos.length - 1))
  const data: [string, ReactNode][] = [
    [t.code, <span className="font-mono">{product.sku}</span>],
    ...(product.barcode ? [[t.barcode, <span className="font-mono">{product.barcode}</span>] as [string, ReactNode]] : []),
    [copy.category, category ?? copy.noCategory],
    ...(product.price !== null ? [[t.price, <span className="font-semibold">{formatCurrency(product.price)}</span>] as [string, ReactNode]] : []),
    [t.available, stockOf(product, null).available],
  ]
  return (
    <>
      <PanelHeader title={product.name} />
      <PanelBody>
        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <ProductPhoto id={product.photos[current]} alt={fill(t.photo, { n: current + 1, name: product.name })} className="aspect-square w-full rounded-lg object-contain max-md:max-h-72" />
            {product.photos.length > 1 && (
              <div className="flex gap-2">
                {product.photos.map((id, i) => (
                  <button
                    key={id}
                    type="button"
                    aria-label={fill(t.photo, { n: i + 1, name: product.name })}
                    aria-pressed={i === current}
                    onClick={() => setSelected(i)}
                    className={cn("size-16 overflow-hidden rounded-lg ring-1 ring-foreground/10 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", i === current && "ring-2 ring-foreground/70")}
                  >
                    <ProductPhoto id={id} className="size-full" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-5">
            {!product.active && <Badge variant="neutral">{copy.inactive}</Badge>}
            <dl className="divide-y">
              {data.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-4 py-2 first:pt-0">
                  <dt className="shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 text-right break-words tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <PanelBlock title={t.description}>
              <p className={cn("break-words whitespace-pre-line", !product.description && "text-muted-foreground")}>{product.description || t.noDescription}</p>
            </PanelBlock>
          </div>
        </div>
      </PanelBody>
      <PanelFooter>
        {(can("stock", "edit") || can("prices", "edit")) && <Button variant="edit-soft" onClick={onEdit}><Pencil />{t.edit}</Button>}
        <Button variant="outline" nativeButton={false} render={<Link to={`/stock?articulo=${encodeURIComponent(product.sku)}`} />}><Boxes />{t.stock}</Button>
      </PanelFooter>
    </>
  )
}
