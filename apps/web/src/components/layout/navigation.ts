import {
  ArrowLeftRight,
  Bell,
  BookImage,
  Boxes,
  ChartColumn,
  CreditCard,
  LayoutGrid,
  ListChecks,
  ReceiptText,
  ScanLine,
  SlidersHorizontal,
  Store,
  type LucideIcon,
} from "lucide-react"
import type { Module } from "@/api"
import navigation from "@/data/navigation.json"
import { can } from "@/lib/permissions"

export const NAV_ICONS: Record<string, LucideIcon> = {
  today: ListChecks,
  alerts: Bell,
  orders: ReceiptText,
  payments: CreditCard,
  scan: ScanLine,
  stock: Boxes,
  catalog: BookImage,
  documents: ArrowLeftRight,
  sellers: Store,
  reports: ChartColumn,
  settings: SlidersHorizontal,
  components: LayoutGrid,
}

export interface NavItem {
  path: string
  title: string
  icon: string
  /** Clave de useNavCounts que se muestra como contador. */
  count?: string
  /** Aparece en la barra inferior del teléfono. */
  bottomNav?: boolean
  /** Solo se muestra a quien puede ver este módulo. */
  module?: Module
}

export const NAV = navigation
export const NAV_ITEMS: NavItem[] = navigation.groups.flatMap(g => g.items as NavItem[])

/** El usuario puede abrir este ítem. */
export const canOpen = (item: NavItem) => !item.module || can(item.module)

/** El ítem de navegación de una ruta (la ficha /vendedores/:id cae en Vendedores). */
export const navItemForPath = (path: string) => NAV_ITEMS.find(i => path === i.path || path.startsWith(i.path + "/"))
