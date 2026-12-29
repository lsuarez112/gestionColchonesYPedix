// El catálogo como tabla: más artículos por pantalla y ordenable por cada columna.
import { useMemo, type ReactNode } from "react"
import type { Category, Product } from "@/api"
import { DataTableColumnHeader } from "@/components/data-table/column-header"
import { DataTable, type DataTableColumn } from "@/components/data-table/data-table"
import { Badge } from "@/components/ui/badge"
import { fill, formatCurrency } from "@/lib/format"
import { canSeePrices } from "@/lib/permissions"
import { stockOf } from "@/lib/stock"
import copy from "./copy.json"
import { ProductPhoto } from "./product-photo"

const t = copy.columns

export function ProductTable({ products, categories, onOpen, empty }: {
  products: Product[]
  categories: Category[]
  onOpen: (product: Product) => void
  empty: ReactNode
}) {
  const columns = useMemo<DataTableColumn<Product>[]>(() => {
    const names = new Map(categories.map(c => [c.id, c.name]))
    const right = { className: "text-right tabular-nums" }
    return [
      {
        accessorKey: "name",
        meta: { className: "min-w-64 whitespace-normal" },
        header: ({ column }) => <DataTableColumnHeader column={column} title={t.name} />,
        cell: ({ row: { original: p } }) => (
          <span className="flex items-center gap-3">
            <ProductPhoto id={p.photos[0]} className="h-9 w-12 shrink-0 rounded-md" />
            <button type="button" className="rounded text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={fill(copy.open, p)} onClick={e => { e.stopPropagation(); onOpen(p) }}>
              <span className="font-medium">{p.name}</span>
              <span className="block font-mono text-xs text-muted-foreground">{p.sku}</span>
            </button>
            {!p.active && <Badge variant="neutral">{copy.inactive}</Badge>}
          </span>
        ),
      },
      {
        id: "category",
        accessorFn: p => names.get(p.categoryId ?? 0) ?? copy.noCategory,
        header: ({ column }) => <DataTableColumnHeader column={column} title={copy.category} />,
      },
      {
        id: "variants",
        accessorFn: p => p.variants.filter(v => v.active).length,
        meta: right,
        header: ({ column }) => <DataTableColumnHeader column={column} title={t.variants} numeric />,
      },
      {
        id: "available",
        accessorFn: p => stockOf(p, null).available,
        meta: right,
        header: ({ column }) => <DataTableColumnHeader column={column} title={t.available} numeric />,
      },
      ...(canSeePrices() ? [{
        id: "price",
        accessorFn: (p: Product) => p.price ?? 0,
        meta: right,
        header: ({ column }) => <DataTableColumnHeader column={column} title={t.price} numeric />,
        cell: ({ row }) => formatCurrency(row.original.price ?? 0),
      } satisfies DataTableColumn<Product>] : []),
    ]
    // `onOpen` solo depende de setParams, que es estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories])
  return <DataTable label={copy.title} columns={columns} data={products} onRowClick={onOpen} empty={empty} />
}
