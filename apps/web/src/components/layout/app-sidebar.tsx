import { Suspense } from "react"
import { Link, useLocation, useNavigate } from "react-router"
import { Skeleton } from "@/components/ui/skeleton"
import { ChevronsUpDown, History, LogOut, SlidersHorizontal, Users } from "lucide-react"
import { CURRENT_USER_ID, getAccount, useData } from "@/api"
import {
  ProfileDropdown,
  ProfileDropdownHoldItem,
  ProfileDropdownItem,
  ProfileDropdownSeparator,
} from "@/components/kokonutui/profile-dropdown"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { initials } from "@/lib/format"
import { signOut } from "@/lib/session"
import { cn } from "@/lib/utils"
import { NAV, NAV_ICONS, navItemForPath, type NavItem } from "./navigation"
import { useNavCounts } from "./use-nav-counts"

export function AppSidebar() {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const active = navItemForPath(pathname)

  return (
    <Sidebar collapsible="icon" variant="floating">
      <SidebarHeader>
        <div className="flex items-center gap-2.5 p-1 group-data-[collapsible=icon]:p-0">
          <b className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground">{NAV.brand.initials}</b>
          <span className="truncate leading-tight group-data-[collapsible=icon]:hidden">
            <span className="block text-sm font-semibold">{NAV.brand.name}</span>
            <small className="block text-xs text-muted-foreground">{NAV.brand.subtitle}</small>
          </span>
        </div>
      </SidebarHeader>

      <SidebarContent>
        {NAV.groups.map(group => (
          <SidebarGroup key={group.title}>
            <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {(group.items as NavItem[]).map(item => {
                  const Icon = NAV_ICONS[item.icon]
                  return (
                    <SidebarMenuItem key={item.path}>
                      <SidebarMenuButton
                        isActive={active?.path === item.path}
                        tooltip={item.title}
                        render={<Link to={item.path} onClick={() => setOpenMobile(false)} />}
                      >
                        <Icon />
                        <span>{item.title}</span>
                      </SidebarMenuButton>
                      {item.count && (
                        <Suspense fallback={null}>
                          <NavBadge count={item.count} />
                        </Suspense>
                      )}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <Suspense fallback={<AccountSkeleton />}>
          <AccountMenu
            onSignOut={() => {
              // Cerrar sesión es una acción: borra la sesión y lleva a Ingresar.
              signOut()
              setOpenMobile(false)
              navigate("/ingresar?salio=1", { replace: true })
            }}
            onNavigate={() => setOpenMobile(false)}
          />
        </Suspense>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

function Identity({ name, role, collapsible = false }: { name: string; role: string; collapsible?: boolean }) {
  return (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">{initials(name)}</span>
      <span className={cn("min-w-0 flex-1 truncate text-left leading-tight", collapsible && "group-data-[collapsible=icon]:hidden")}>
        <span className="block truncate text-sm font-medium">{name}</span>
        <small className="block truncate text-xs text-muted-foreground">{role}</small>
      </span>
      <ChevronsUpDown className={cn("size-4 shrink-0 text-muted-foreground", collapsible && "group-data-[collapsible=icon]:hidden")} aria-hidden="true" />
    </>
  )
}

const ACCOUNT_ROW = "flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring"

/** Cuenta: el pie del menú lateral se abre hacia arriba con accesos de la cuenta y salir (manteniendo). */
function AccountMenu({ onSignOut, onNavigate }: { onSignOut: () => void; onNavigate: () => void }) {
  const a = NAV.account
  const { users, roles } = useData(getAccount)
  const me = users.find(u => u.id === CURRENT_USER_ID)!
  const name = me.name
  const role = roles.find(r => r.id === me.role)?.name ?? ""
  return (
    <ProfileDropdown
      label={a.menuLabel}
      triggerLabel={a.open}
      side="top"
      align="start"
      // Expandido toma el ancho del pie; colapsado, este mínimo (sale del lateral hacia la derecha).
      width={216}
      triggerClassName={cn(ACCOUNT_ROW, "group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:p-0")}
      anchorClassName={ACCOUNT_ROW}
      trigger={<Identity name={name} role={role} collapsible />}
      anchor={<Identity name={name} role={role} />}
    >
      <ProfileDropdownItem icon={<Users />} label={a.users} to="/configuracion?seccion=usuarios" onSelect={onNavigate} />
      <ProfileDropdownItem icon={<History />} label={a.activity} to="/configuracion?seccion=actividad" onSelect={onNavigate} />
      <ProfileDropdownItem icon={<SlidersHorizontal />} label={a.settings} to="/configuracion" onSelect={onNavigate} />
      <ProfileDropdownSeparator />
      <ProfileDropdownHoldItem
        icon={<LogOut />}
        label={NAV.signOut}
        hint={a.signOutHint}
        retryHint={a.signOutRetry}
        srHint={a.signOutSr}
        onComplete={onSignOut}
      />
    </ProfileDropdown>
  )
}

/** Contador de la navegación; aparece cuando llegan los datos. */
function NavBadge({ count }: { count: string }) {
  const n = useNavCounts().counts[count] ?? 0
  if (!n) return null
  return (
    <SidebarMenuBadge
      className={cn("rounded-full tabular-nums", count === "alerts" ? "bg-warning-soft text-warning-ink" : "bg-muted text-muted-foreground")}
    >
      {n}
    </SidebarMenuBadge>
  )
}

function AccountSkeleton() {
  return (
    <div className="flex items-center gap-2.5 p-1.5 group-data-[collapsible=icon]:p-0" aria-hidden="true">
      <Skeleton className="size-8 shrink-0 rounded-full" />
      <span className="flex flex-1 flex-col gap-1.5 group-data-[collapsible=icon]:hidden">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="h-3 w-20" />
      </span>
    </div>
  )
}
