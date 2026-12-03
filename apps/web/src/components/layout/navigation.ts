import {
  ArrowLeftRight,
  Bell,
  Boxes,
  ChartColumn,
  LayoutGrid,
  ListChecks,
  ReceiptText,
  ScanLine,
  SlidersHorizontal,
  Store,
  type LucideIcon,
} from "lucide-react"
import navigation from "@/data/navigation.json"

export const NAV_ICONS: Record<string, LucideIcon> = {
  today: ListChecks,
  alerts: Bell,
  orders: ReceiptText,
  scan: ScanLine,
  stock: Boxes,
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
}

export const NAV = navigation
export const NAV_ITEMS: NavItem[] = navigation.groups.flatMap(g => g.items)

/** El ítem de navegación de una ruta (la ficha /vendedores/:id cae en Vendedores). */
export const navItemForPath = (path: string) => NAV_ITEMS.find(i => path === i.path || path.startsWith(i.path + "/"))
