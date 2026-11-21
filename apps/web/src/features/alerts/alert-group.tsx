import type { Alert, AlertField, Seller } from "@/api/types"

// Forma de los grupos de la bandeja (alert-inbox.tsx): un grupo por vendedor o por producto.

export interface GroupItem { alert: Alert; fields: AlertField[]; severity: number }
export interface GroupData {
  key: string
  /** Vista por vendedor. */
  seller?: Seller
  /** Vista por producto. */
  sku?: string
  name?: string
  items: GroupItem[]
}
