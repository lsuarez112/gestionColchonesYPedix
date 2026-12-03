import { ClipboardCheck, PackageMinus, PackagePlus, Truck, type LucideIcon } from "lucide-react"
import type { DocumentType } from "@/api/types"

/** El mismo dibujo para cada tipo de documento en todas las pantallas. */
export const DOCUMENT_ICONS: Record<DocumentType, LucideIcon> = { entry: PackagePlus, exit: PackageMinus, count: ClipboardCheck, transfer: Truck }
