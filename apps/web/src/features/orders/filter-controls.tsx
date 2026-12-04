import type { Seller } from "@/api/types"
import { SearchField } from "@/components/domain/search-field"
import labels from "@/data/labels.json"
import copy from "./copy.json"
import { ALL, STATUS_FILTERS, type OrderSort } from "./order-utils"

interface Option { value: string; label: string }

export const sellerOptions = (sellers: Seller[]): Option[] => [
  { value: ALL, label: copy.allSellers },
  ...sellers.map(s => ({ value: s.id, label: s.name })),
]

const statusLabels = { ...labels.orderStatus, open: copy.open, shortage: copy.shortage, all: copy.allStatuses }
export const statusOptions: Option[] = STATUS_FILTERS.map(s => ({ value: s, label: statusLabels[s] }))

export const sortOptions: Option[] = (Object.keys(copy.orderBy) as OrderSort[]).map(k => ({ value: k, label: copy.orderBy[k] }))

export function OrderSearch(props: { value: string; onChange: (v: string) => void; className?: string }) {
  return <SearchField label={copy.search} {...props} />
}
