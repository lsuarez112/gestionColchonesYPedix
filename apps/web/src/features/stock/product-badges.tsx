// Lo importante de un artículo de un vistazo: estado del stock, categoría y avisos de carga.
import { getCategories, useData, type Product } from "@/api"
import { Badge } from "@/components/ui/badge"
import { fill } from "@/lib/format"
import copy from "./copy.json"
import { stockProblem } from "./stock-utils"

const t = copy.badges

export function ProductBadges({ product, storeIds, showCategory = true }: {
  product: Product
  /** Tiendas que se miran para faltantes y mínimo. */
  storeIds: string[]
  /** En el catálogo la categoría ya figura en la ficha. */
  showCategory?: boolean
}) {
  const categories = useData(getCategories)
  const category = categories.find(c => c.id === product.categoryId)?.name
  const { missing, low } = stockProblem(product, storeIds)

  return (
    <ul aria-label={t.label} className="flex flex-wrap gap-1.5">
      <li>
        {!product.active ? <Badge variant="neutral">{copy.inactive}</Badge>
          : missing ? <Badge variant="error">{fill(copy.missing, { n: missing })}</Badge>
          : low ? <Badge variant="warning">{copy.low}</Badge>
          : <Badge variant="success">{t.ok}</Badge>}
      </li>
      {showCategory && <li><Badge variant="outline">{category ?? t.noCategory}</Badge></li>}
      {product.price === 0 && <li><Badge variant="warning">{t.noPrice}</Badge></li>}
      {!product.barcode && <li><Badge variant="neutral">{t.noBarcode}</Badge></li>}
      {!product.photos.length && <li><Badge variant="neutral">{t.noPhoto}</Badge></li>}
    </ul>
  )
}
