import { useLocation } from "react-router"
import { Construction, LayoutGrid } from "lucide-react"
import { navItemForPath, NAV } from "@/components/layout/navigation"
import { EmptyState } from "./empty-state"
import { PageHeader } from "./page-header"

/** Lugar de una pantalla que todavía no se migró. */
export function PendingPage() {
  const { pathname } = useLocation()
  return (
    <>
      <PageHeader title={navItemForPath(pathname)?.title ?? NAV.pending.title} />
      <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
        <EmptyState
          icon={Construction}
          title={NAV.pending.title}
          description={NAV.pending.description}
          action={{ label: NAV.pending.action, icon: LayoutGrid, to: "/componentes" }}
        />
      </div>
    </>
  )
}
