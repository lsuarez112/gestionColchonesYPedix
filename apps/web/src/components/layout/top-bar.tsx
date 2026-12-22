import { Suspense } from "react"
import { useLocation, useNavigate } from "react-router"
import { Download, GraduationCap, Link2, Monitor, Moon, PlugZap, Sun, Zap } from "lucide-react"
import { toast } from "@/lib/toast"
import { useTheme } from "@/components/theme-provider"
import { Skeleton } from "@/components/ui/skeleton"
import { Freshness } from "./freshness"
import {
  ProfileDropdown,
  ProfileDropdownChoice,
  ProfileDropdownItem,
  ProfileDropdownSeparator,
} from "@/components/kokonutui/profile-dropdown"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import TOURS from "@/data/tours.json"
import { replayTour } from "@/lib/tours"
import { NAV, navItemForPath } from "./navigation"
import { useNavCounts } from "./use-nav-counts"

type Theme = "system" | "light" | "dark"
const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon } satisfies Record<Theme, unknown>

export function TopBar() {
  const { pathname } = useLocation()
  const title = navItemForPath(pathname)?.title ?? ""
  return (
    // Teléfono: barra pegada arriba de borde a borde. Escritorio: tarjeta flotante como el menú
    // lateral, a 12 px de los bordes. El blur queda porque el contenido pasa por debajo al hacer scroll.
    <header
      className={cn(
        "sticky top-0 z-20 flex h-13 shrink-0 items-center gap-2 border-b bg-background/75 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-md",
        "md:top-3 md:mt-3 md:mr-3 md:h-12 md:rounded-xl md:border-b-0 md:bg-panel md:px-3 md:pt-0 md:shadow-card md:ring-1 md:ring-foreground/10 md:backdrop-blur-xl",
        // Franja de 12 px sobre la barra: el contenido que sube se desvanece en lugar de asomar.
        "md:before:pointer-events-none md:before:absolute md:before:inset-x-0 md:before:-top-3 md:before:h-3 md:before:bg-linear-to-b md:before:from-background md:before:to-background/0",
      )}
    >
      <SidebarTrigger className="-ml-1 max-md:size-11" />
      <span className="truncate text-sm font-medium">{title}</span>

      {/* Frescura de los datos y herramientas: esperan los datos sin frenar el resto de la barra. */}
      <Suspense fallback={<Skeleton className="ml-auto h-8 w-44 rounded-full" />}>
        <span data-tour="sync" className="ml-auto flex min-w-0"><Freshness /></span>
      </Suspense>
      <Suspense fallback={<Skeleton className="size-8 rounded-lg" />}>
        <span data-tour="tools" className="flex"><QuickTools /></span>
      </Suspense>
    </header>
  )
}

/**
 * Herramientas rápidas: el tema (antes un menú propio) y atajos que sirven desde cualquier pantalla.
 * Mismo morph que la cuenta, abriendo hacia abajo desde la esquina derecha.
 */
function QuickTools() {
  const { offline } = useNavCounts()
  const { theme, setTheme } = useTheme()
  const navigate = useNavigate()
  const t = NAV.tools

  const copyLink = () =>
    navigator.clipboard
      .writeText(window.location.href)
      .then(() => toast.success(t.copied, { description: t.copiedDescription }))
      .catch(() => toast.error(t.copyFailed))

  const testConnections = () =>
    offline > 0
      ? toast.error(`${offline} ${t.someOffline[offline === 1 ? 0 : 1]}`, { description: t.someOfflineDescription })
      : toast.success(t.allConnected)

  return (
    <ProfileDropdown
      label={t.title}
      triggerLabel={t.title}
      side="bottom"
      align="end"
      width={280}
      triggerClassName="flex h-8 min-w-8 max-md:h-11 max-md:min-w-11 items-center justify-end rounded-lg text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
      trigger={<span className="grid size-8 place-items-center"><Zap className="size-4" /></span>}
      anchor={
        <>
          <span className="flex-1 pl-3 text-left font-medium">{t.title}</span>
          <span className="grid size-8 place-items-center"><Zap className="size-4" /></span>
        </>
      }
    >
      <ProfileDropdownChoice
        label={NAV.theme.title}
        value={theme}
        onChange={v => setTheme(v as Theme)}
        options={NAV.theme.options.map(o => {
          const Icon = THEME_ICONS[o.value as Theme]
          return { value: o.value as Theme, label: o.title, icon: <Icon /> }
        })}
      />
      <ProfileDropdownSeparator />
      <ProfileDropdownItem icon={<Link2 />} label={t.copyLink} onSelect={copyLink} />
      <ProfileDropdownItem icon={<Download />} label={t.export} onSelect={() => navigate("/reportes?exportar=1")} />
      <ProfileDropdownItem icon={<PlugZap />} label={t.testConnections} onSelect={testConnections} />
      <ProfileDropdownSeparator />
      <ProfileDropdownItem icon={<GraduationCap />} label={TOURS.labels.replay} onSelect={replayTour} />
    </ProfileDropdown>
  )
}
