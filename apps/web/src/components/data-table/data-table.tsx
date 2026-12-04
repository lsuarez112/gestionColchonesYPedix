import { SearchX } from "lucide-react"
import { EmptyState } from "@/components/domain/empty-state"
import { SearchField } from "@/components/domain/search-field"
import { memo, useState, type MouseEvent, type ReactNode } from "react"
import {
  FlexRender,
  useTable,
  type ColumnDef,
  type ColumnFiltersState,
  type ColumnVisibilityState,
  type ReactTable,
  type Row,
  type RowData,
  type SortingState,
} from "@tanstack/react-table"
import { Settings2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useScrollPages } from "@/hooks/use-scroll-pages"
import { cn } from "@/lib/utils"
import { features, type DataTableFeatures } from "./features"

/** `meta.title` da el nombre de la columna en el menú "Columnas"; `meta.className` se aplica a th y td. */
export interface DataTableColumnMeta {
  title?: string
  className?: string
}

export type DataTableColumn<TData extends RowData> = ColumnDef<DataTableFeatures, TData>
export type DataTableInstance<TData extends RowData> = ReactTable<DataTableFeatures, TData>

export interface DataTableProps<TData extends RowData> {
  columns: DataTableColumn<TData>[]
  data: TData[]
  /** Nombre accesible de la tabla. */
  label: string
  /** Búsqueda libre sobre las columnas de texto. */
  search?: { placeholder: string }
  /** Filtros propios del módulo (selects, toggles) junto a la búsqueda. Reciben la tabla. */
  filters?: (table: DataTableInstance<TData>) => ReactNode
  initialSorting?: SortingState
  initialHidden?: ColumnVisibilityState
  /** La fila entera abre el detalle (critica.md: "fila entera clickeable"). */
  onRowClick?: (row: TData) => void
  /** Marca de fila (ej. tienda sin conexión). */
  rowClassName?: (row: Row<DataTableFeatures, TData>) => string | undefined
  /** Texto (se muestra como estado vacío chico) o un <EmptyState> propio con acción. */
  empty?: ReactNode
  /** Entera, sin buscador ni scroll propio: para tablas cortas (4 vendedores, 7 productos). */
  compact?: boolean
  labels?: Partial<typeof LABELS>
}

const LABELS = {
  columns: "Columnas",
  columnsTitle: "Mostrar columnas",
  results: (n: number) => (n === 1 ? "1 resultado" : `${n} resultados`),
  noResults: "No hay resultados para este filtro.",
}

const metaOf = (def: unknown) => (def as { meta?: DataTableColumnMeta }).meta

interface BodyRowProps {
  row: Row<DataTableFeatures, RowData>
  className: string
  /** Solo para comparar: si cambian, la fila se tiene que volver a dibujar. */
  columns: unknown
  visibility: unknown
}

/** Se redibuja solo si cambió su dato o las columnas: abrir un detalle o cargar más filas no toca las que ya están. */
const BodyRow = memo(function BodyRow({ row, className }: BodyRowProps) {
  return (
    <TableRow className={className}>
      {row.getVisibleCells().map(cell => (
        <TableCell key={cell.id} className={cn("h-11 px-4", metaOf(cell.column.columnDef)?.className)}>
          <FlexRender cell={cell} />
        </TableCell>
      ))}
    </TableRow>
  )
  // TanStack crea las filas de nuevo al filtrar: lo que dice si cambió es su dato.
}, (a, b) => a.row.original === b.row.original && a.className === b.className && a.columns === b.columns && a.visibility === b.visibility)

export function DataTable<TData extends RowData>({
  columns,
  data,
  label,
  search,
  filters,
  initialSorting = [],
  initialHidden = {},
  onRowClick,
  rowClassName,
  empty,
  compact,
  labels,
}: DataTableProps<TData>) {
  const t = { ...LABELS, ...labels }
  const [sorting, setSorting] = useState<SortingState>(initialSorting)
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>(initialHidden)
  const [globalFilter, setGlobalFilter] = useState("")

  const table = useTable({
    features,
    data,
    columns,
    // Por dato y no por posición: al buscar u ordenar, las filas que siguen se reutilizan.
    getRowId: (row, index) => String((row as { id?: unknown }).id ?? (row as { sku?: unknown }).sku ?? index),
    globalFilterFn: "includesString",
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onGlobalFilterChange: setGlobalFilter,
    state: { sorting, columnFilters, columnVisibility, globalFilter },
  })

  const rows = table.getRowModel().rows
  const [visible, more] = useScrollPages(rows, compact ? Infinity : undefined)
  const hideable = table.getAllColumns().filter(c => c.getCanHide())
  // Un solo escucha para todas las filas. Un menú o diálogo abierto desde una fila está fuera de la tabla en la
  // página, así que lo que se toca ahí no la abre. Con teclado se entra por el botón o enlace de la primera celda.
  const openRow = (event: MouseEvent) => {
    const target = event.target as Element
    const row = event.currentTarget.contains(target) && rows[target.closest("tr")!.sectionRowIndex]
    if (row) onRowClick?.(row.original)
  }
  const showToolbar = !!search || !!filters || (!compact && hideable.length > 0)

  return (
    <div className="flex flex-col gap-3">
      {showToolbar && (
        <div className="flex flex-wrap items-center gap-2">
          {search && (
            <SearchField label={search.placeholder} value={globalFilter} onChange={setGlobalFilter} className="w-full sm:w-64" />
          )}
          {filters?.(table)}
          {!compact && hideable.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" className="ml-auto hidden md:inline-flex" />}>
                <Settings2 />
                {t.columns}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>{t.columnsTitle}</DropdownMenuLabel>
                  {hideable.map(c => (
                    <DropdownMenuCheckboxItem key={c.id} checked={c.getIsVisible()} onCheckedChange={v => c.toggleVisibility(!!v)}>
                      {metaOf(c.columnDef)?.title ?? c.id}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
        <Table
          aria-label={label}
          // Escritorio: el encabezado queda fijo y el scroll es de la tabla. Teléfono: scroll de la página.
          viewportClassName={compact ? undefined : "[--fade-start:0px]! md:max-h-[max(20rem,calc(100svh-19.5rem))]"}
          more={more}
        >
          <TableHeader>
            {table.getHeaderGroups().map(group => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map(h => {
                  const s = h.column.getIsSorted()
                  return (
                    <TableHead
                      key={h.id}
                      className={cn("h-10 px-4 text-[0.8125rem] text-muted-foreground", !compact && "sticky top-0 z-10 bg-card shadow-[inset_0_-1px_var(--border)]", metaOf(h.column.columnDef)?.className)}
                      aria-sort={s === "asc" ? "ascending" : s === "desc" ? "descending" : undefined}
                    >
                      {h.isPlaceholder ? null : <table.FlexRender header={h} />}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody onClick={onRowClick && openRow}>
            {rows.length ? (
              visible.map(row => (
                <BodyRow
                  key={row.id}
                  row={row as unknown as BodyRowProps["row"]}
                  className={cn(onRowClick && "cursor-pointer", rowClassName?.(row))}
                  columns={columns}
                  visibility={columnVisibility}
                />
              ))
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={table.getVisibleLeafColumns().length} className="p-0 whitespace-normal">
                  {typeof (empty ?? t.noResults) === "string" ? <EmptyState size="sm" icon={SearchX} title={(empty ?? t.noResults) as string} /> : empty}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {!compact && <p className="text-[0.8125rem] text-muted-foreground" role="status">{t.results(rows.length)}</p>}
    </div>
  )
}
