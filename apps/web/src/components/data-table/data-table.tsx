import { SearchX } from "lucide-react"
import { EmptyState } from "@/components/domain/empty-state"
import { useState, type ReactNode } from "react"
import {
  useTable,
  type ColumnDef,
  type ColumnFiltersState,
  type ColumnVisibilityState,
  type ReactTable,
  type Row,
  type RowData,
  type SortingState,
} from "@tanstack/react-table"
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Search, Settings2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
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
  pageSize?: number
  /** La fila entera abre el detalle (critica.md: "fila entera clickeable"). */
  onRowClick?: (row: TData) => void
  /** Marca de fila (ej. tienda sin conexión). */
  rowClassName?: (row: Row<DataTableFeatures, TData>) => string | undefined
  /** Texto (se muestra como estado vacío chico) o un <EmptyState> propio con acción. */
  empty?: ReactNode
  /** Sin buscador ni paginación: para tablas cortas (4 vendedores, 7 productos). */
  compact?: boolean
  labels?: Partial<typeof LABELS>
}

const LABELS = {
  columns: "Columnas",
  columnsTitle: "Mostrar columnas",
  rowsPerPage: "Filas por página",
  page: (n: number, of: number) => `Página ${n} de ${of}`,
  results: (n: number) => (n === 1 ? "1 resultado" : `${n} resultados`),
  noResults: "No hay resultados para este filtro.",
  first: "Primera página",
  previous: "Página anterior",
  next: "Página siguiente",
  last: "Última página",
}

export function DataTable<TData extends RowData>({
  columns,
  data,
  label,
  search,
  filters,
  initialSorting = [],
  initialHidden = {},
  pageSize = 10,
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
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: compact ? Number.MAX_SAFE_INTEGER : pageSize })

  const table = useTable({
    features,
    data,
    columns,
    globalFilterFn: "includesString",
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onGlobalFilterChange: setGlobalFilter,
    onPaginationChange: setPagination,
    state: { sorting, columnFilters, columnVisibility, globalFilter, pagination },
  })

  const rows = table.getRowModel().rows
  const total = table.getFilteredRowModel().rows.length
  const hideable = table.getAllColumns().filter(c => c.getCanHide())
  const metaOf = (def: unknown) => (def as { meta?: DataTableColumnMeta }).meta
  const showToolbar = !!search || !!filters || (!compact && hideable.length > 0)

  return (
    <div className="flex flex-col gap-3">
      {showToolbar && (
        <div className="flex flex-wrap items-center gap-2">
          {search && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={globalFilter}
                onChange={e => { setGlobalFilter(e.target.value); table.setPageIndex(0) }}
                placeholder={search.placeholder}
                aria-label={search.placeholder}
                className="pl-8"
              />
            </div>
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
        <Table aria-label={label}>
          <TableHeader>
            {table.getHeaderGroups().map(group => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map(h => {
                  const s = h.column.getIsSorted()
                  return (
                    <TableHead
                      key={h.id}
                      className={cn("h-10 px-4 text-[0.8125rem] text-muted-foreground", metaOf(h.column.columnDef)?.className)}
                      aria-sort={s === "asc" ? "ascending" : s === "desc" ? "descending" : undefined}
                    >
                      {h.isPlaceholder ? null : <table.FlexRender header={h} />}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map(row => (
                <TableRow
                  key={row.id}
                  className={cn(onRowClick && "cursor-pointer", rowClassName?.(row))}
                  // Objetivo de clic grande; con teclado se entra por el botón o enlace de la primera celda.
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                >
                  {row.getVisibleCells().map(cell => (
                    <TableCell key={cell.id} className={cn("h-11 px-4", metaOf(cell.column.columnDef)?.className)}>
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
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

      {!compact && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <p className="flex-1 text-muted-foreground" role="status">{t.results(total)}</p>
          <div className="flex items-center gap-2">
            <span className="hidden text-muted-foreground sm:inline">{t.rowsPerPage}</span>
            <Select value={String(pagination.pageSize)} onValueChange={v => table.setPageSize(Number(v))}>
              <SelectTrigger size="sm" className="w-18" aria-label={t.rowsPerPage}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 20, 50].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <span className="tabular-nums">{t.page(pagination.pageIndex + 1, Math.max(1, table.getPageCount()))}</span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" className="hidden lg:inline-flex" onClick={() => table.setPageIndex(0)} disabled={!table.getCanPreviousPage()} aria-label={t.first}><ChevronsLeft /></Button>
            <Button variant="outline" size="icon-sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} aria-label={t.previous}><ChevronLeft /></Button>
            <Button variant="outline" size="icon-sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} aria-label={t.next}><ChevronRight /></Button>
            <Button variant="outline" size="icon-sm" className="hidden lg:inline-flex" onClick={() => table.setPageIndex(table.getPageCount() - 1)} disabled={!table.getCanNextPage()} aria-label={t.last}><ChevronsRight /></Button>
          </div>
        </div>
      )}
    </div>
  )
}
