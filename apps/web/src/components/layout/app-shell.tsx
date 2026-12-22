import { useEffect } from "react"
import { DataProvider } from "@/api"
import { Outlet, useLocation } from "react-router"
import { m } from "motion/react"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { pageEnter } from "@/lib/motion"
import { AppSidebar } from "./app-sidebar"
import { BackgroundLines } from "./background-lines"
import { BottomNav } from "./bottom-nav"
import { NAV, navItemForPath } from "./navigation"
import { OrderAlerts } from "./order-alerts"
import { TopBar } from "./top-bar"
import { Tour } from "./tour"

export function AppShell() {
  const { pathname } = useLocation()
  useEffect(() => {
    const title = navItemForPath(pathname)?.title
    document.title = title ? `${title} · ${NAV.appName}` : NAV.appName
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <>
      <BackgroundLines />
      <DataProvider>
        <OrderAlerts />
        <SidebarProvider>
          <AppSidebar />
          {/* Transparente: deja ver el fondo de líneas detrás del contenido */}
          <SidebarInset className="min-w-0 bg-transparent">
            <TopBar />
            <div className="mx-auto w-full max-w-6xl px-4 pt-6 pb-28 md:px-6 md:pt-8 md:pb-16">
              {/* Cada ruta trae su Suspense con su esqueleto (router.tsx). */}
              <m.div key={pathname} variants={pageEnter} initial="hidden" animate="visible">
                <Outlet />
              </m.div>
            </div>
          </SidebarInset>
          <BottomNav />
          <Tour />
        </SidebarProvider>
      </DataProvider>
    </>
  )
}
