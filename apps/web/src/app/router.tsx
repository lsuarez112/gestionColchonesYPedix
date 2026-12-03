import { type ComponentType, Suspense } from "react"
import { createBrowserRouter, Navigate, redirect } from "react-router"
import {
  AlertsSkeleton, GenericSkeleton, OrdersSkeleton, ReportsSkeleton, SellerDetailSkeleton, SellersSkeleton, SettingsSkeleton, TodaySkeleton,
} from "@/components/domain/skeletons"
import { AppShell } from "@/components/layout/app-shell"
import { RouteError } from "@/components/layout/route-error"
import { loadSession } from "@/lib/session"

// Cada pantalla vive en src/features/<module>/ y se carga aparte (code splitting).
// Las rutas quedan en español porque las ve el usuario. Mientras llegan los datos, cada pantalla muestra
// su propio esqueleto (misma forma que sus tarjetas).
const page = (load: () => Promise<{ default: ComponentType }>, Fallback: ComponentType = GenericSkeleton) => async () => {
  const Page = (await load()).default
  return {
    Component: () => (
      <Suspense fallback={<Fallback />}>
        <Page />
      </Suspense>
    ),
  }
}

// Sin sesión, cualquier pantalla del shell manda a /ingresar recordando a dónde se iba (?volver=).
async function requireSession({ request }: { request: Request }) {
  if (await loadSession()) return null
  const url = new URL(request.url)
  const back = url.pathname + url.search
  return redirect(back === "/" ? "/ingresar" : `/ingresar?volver=${encodeURIComponent(back)}`)
}

export const router = createBrowserRouter([
  {
    path: "/ingresar",
    errorElement: <RouteError />,
    hydrateFallbackElement: <></>,
    // Con sesión abierta, entrar a /ingresar no tiene sentido: va a Hoy.
    loader: async () => ((await loadSession()) ? redirect("/hoy") : null),
    lazy: page(() => import("@/features/sign-in/page")),
  },
  {
    element: <AppShell />,
    errorElement: <RouteError />,
    hydrateFallbackElement: <></>,
    loader: requireSession,
    children: [
      { index: true, element: <Navigate to="/hoy" replace /> },
      { path: "hoy", lazy: page(() => import("@/features/today/page"), TodaySkeleton) },
      { path: "alertas", lazy: page(() => import("@/features/alerts/page"), AlertsSkeleton) },
      { path: "pedidos", lazy: page(() => import("@/features/orders/page"), OrdersSkeleton) },
      { path: "escanear", lazy: page(() => import("@/features/scan/page")) },
      { path: "stock", lazy: page(() => import("@/features/stock/page")) },
      { path: "documentos", lazy: page(() => import("@/features/documents/page")) },
      { path: "vendedores", lazy: page(() => import("@/features/sellers/page"), SellersSkeleton) },
      { path: "vendedores/:sellerId/:tab?", lazy: page(() => import("@/features/sellers/detail-page"), SellerDetailSkeleton) },
      { path: "reportes", lazy: page(() => import("@/features/reports/page"), ReportsSkeleton) },
      { path: "configuracion", lazy: page(() => import("@/features/settings/page"), SettingsSkeleton) },
      { path: "componentes", lazy: page(() => import("@/features/components/page")) },
      { path: "*", element: <Navigate to="/hoy" replace /> },
    ],
  },
])
