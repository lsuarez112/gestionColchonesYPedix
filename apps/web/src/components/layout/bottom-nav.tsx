import { Suspense } from "react"
import { Link, useLocation } from "react-router"
import { Ellipsis } from "lucide-react"
import { useSidebar } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import { RollingNumber } from "@/components/domain/rolling-number"
import { canOpen, NAV, NAV_ICONS, NAV_ITEMS, navItemForPath } from "./navigation"
import { useNavCounts } from "./use-nav-counts"


/** Teléfono: las páginas de trabajo al pulgar, con Escanear al centro; el resto, en "Más" (abre el menú). */
export function BottomNav() {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  const active = navItemForPath(pathname)
  const inMore = !!active && !active.bottomNav
  /** Contadores de lo que está en "Más": sin esto, un registro por aprobar o un traslado no se ven. */
  const moreCounts = NAV_ITEMS.flatMap(i => (!i.bottomNav && i.count && canOpen(i) ? [i.count] : []))
  const base = "relative flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[0.6875rem] font-medium text-muted-foreground"

  return (
    <nav data-tour="nav-mobile" aria-label={NAV.mainPagesLabel} className="pb-safe fixed inset-x-0 bottom-0 z-20 flex gap-1 border-t bg-background/85 px-2 pt-1 backdrop-blur-md md:hidden">
      {NAV_ITEMS.filter(i => i.bottomNav && canOpen(i)).map(item => {
        const Icon = NAV_ICONS[item.icon]
        const current = active?.path === item.path
        return (
          <Link key={item.path} to={item.path} aria-current={current ? "page" : undefined} className={cn(base, current && "text-foreground")}>
            {item.icon === "scan" ? (
              <span className="-mt-5 grid size-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-card ring-4 ring-background transition-transform active:scale-95">
                <Icon className="size-6" />
              </span>
            ) : (
              <Icon className="size-5" />
            )}
            {item.title}
            {item.count && (
              <Suspense fallback={null}>
                <CountBadge counts={[item.count]} />
              </Suspense>
            )}
          </Link>
        )
      })}
      <button type="button" onClick={() => setOpenMobile(true)} aria-current={inMore ? "page" : undefined} className={cn(base, inMore && "text-foreground")}>
        <Ellipsis className="size-5" />
        {NAV.more}
        <Suspense fallback={null}>
          <CountBadge counts={moreCounts} />
        </Suspense>
      </button>
    </nav>
  )
}

/** Contador sobre el icono; mientras llegan los datos no se muestra (no ocupa lugar). */
function CountBadge({ counts }: { counts: string[] }) {
  const all = useNavCounts().counts
  const n = counts.reduce((sum, key) => sum + all[key], 0)
  if (!n) return null
  return (
    <span
      className={cn(
        "absolute top-1 left-1/2 ml-1.5 min-w-4 rounded-full px-1 text-center text-[0.625rem] leading-4 tabular-nums",
        counts.includes("shortages") ? "bg-warning text-warning-foreground" : "bg-primary text-primary-foreground",
      )}
    >
      <RollingNumber value={n} />
    </span>
  )
}
