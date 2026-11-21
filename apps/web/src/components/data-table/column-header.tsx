import type { Column, RowData } from "@tanstack/react-table"
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react"
import { cn } from "@/lib/utils"
import type { DataTableFeatures } from "./features"

interface DataTableColumnHeaderProps<TData extends RowData> {
  column: Column<DataTableFeatures, TData, unknown>
  title: string
  /** Importes y cantidades: el título va a la derecha, como sus valores. */
  numeric?: boolean
}

/** Título de columna que ordena al tocarlo: asc → desc → sin orden. */
export function DataTableColumnHeader<TData extends RowData>({ column, title, numeric }: DataTableColumnHeaderProps<TData>) {
  if (!column.getCanSort()) return <span className={cn(numeric && "block text-right")}>{title}</span>
  const sorted = column.getIsSorted()
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ChevronsUpDown
  const next = sorted === "asc" ? "de mayor a menor" : sorted === "desc" ? "quitar orden" : "de menor a mayor"
  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      className={cn(
        "-mx-2 inline-flex h-7 items-center gap-1 rounded-md px-2 font-medium hover:bg-muted hover:text-foreground",
        numeric && "-mr-2 ml-auto flex flex-row-reverse",
        sorted && "text-foreground",
      )}
      aria-label={`${title}: ordenar ${next}`}
    >
      {title}
      <Icon className={cn("size-3.5", !sorted && "opacity-50")} />
    </button>
  )
}
