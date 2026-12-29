import { type ComponentType, lazy, type ReactNode, Suspense } from "react"
import { createBrowserRouter, Navigate, redirect } from "react-router"
import {
  AlertsSkeleton, CatalogSkeleton, DocumentsSkeleton, LinkProductsSkeleton, OrderEditSkeleton, OrdersSkeleton, PaymentsSkeleton, ReportsSkeleton, ScanSkeleton, SellerDetailSkeleton, SellersSkeleton, SettingsSkeleton,
  StockSkeleton, TodaySkeleton, VariantsSkeleton,
} from "@/components/domain/skeletons"
import type { Module } from "@/api"
import { AppShell } from "@/components/layout/app-shell"
import { NAV_ITEMS } from "@/components/layout/navigation"
import { RequireModule } from "@/components/layout/no-access"
import { RouteError } from "@/components/layout/route-error"
import { loadSession } from "@/lib/session"

// Cada pantalla vive en src/features/<module>/ y se carga aparte (code splitting).
// Las rutas quedan en español porque las ve el usuario. Al tocar un enlace aparece enseguida el esqueleto de esa
// pantalla (misma forma que sus tarjetas), mientras llegan su código y sus datos.
const page = (load: () => Promise<{ default: ComponentType }>, fallback: ReactNode = null) => {
  const Page = lazy(load)
  return <Suspense fallback={fallback}><Page /></Suspense>
}

/** Pantalla de un módulo con permiso: sin acceso muestra el aviso en vez de la pantalla. */
const guarded = (module: Module, path: string, element: ReactNode) => (
  <RequireModule module={module} title={NAV_ITEMS.find(i => i.path === path)?.title ?? ""}>{element}</RequireModule>
)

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
    element: page(() => import("@/features/sign-in/page")),
  },
  {
    // La abre el cliente al volver de Mercado Pago: sin sesión.
    path: "/pago/:id",
    errorElement: <RouteError />,
    element: page(() => import("@/features/payments/return-page")),
  },
  {
    element: <AppShell />,
    errorElement: <RouteError />,
    hydrateFallbackElement: <></>,
    loader: requireSession,
    children: [
      { index: true, element: <Navigate to="/hoy" replace /> },
      { path: "hoy", element: page(() => import("@/features/today/page"), <TodaySkeleton />) },
      { path: "alertas", element: page(() => import("@/features/alerts/page"), <AlertsSkeleton />) },
      { path: "pedidos", element: guarded("orders", "/pedidos", page(() => import("@/features/orders/page"), <OrdersSkeleton />)) },
      { path: "pedidos/nuevo", element: guarded("orders", "/pedidos", page(() => import("@/features/orders/edit-page"), <OrderEditSkeleton />)) },
      { path: "pedidos/vincular", element: guarded("orders", "/pedidos", page(() => import("@/features/orders/link-page"), <LinkProductsSkeleton />)) },
      { path: "pedidos/:orderId/editar", element: guarded("orders", "/pedidos", page(() => import("@/features/orders/edit-page"), <OrderEditSkeleton />)) },
      { path: "cobros", element: guarded("payments", "/cobros", page(() => import("@/features/payments/page"), <PaymentsSkeleton />)) },
      { path: "escanear", element: page(() => import("@/features/scan/page"), <ScanSkeleton />) },
      { path: "stock", element: guarded("stock", "/stock", page(() => import("@/features/stock/page"), <StockSkeleton />)) },
      { path: "catalogo", element: guarded("stock", "/catalogo", page(() => import("@/features/catalog/page"), <CatalogSkeleton />)) },
      { path: "catalogo/:sku/variantes", element: guarded("stock", "/catalogo", page(() => import("@/features/catalog/variants-page"), <VariantsSkeleton />)) },
      { path: "documentos", element: guarded("documents", "/documentos", page(() => import("@/features/documents/page"), <DocumentsSkeleton />)) },
      { path: "vendedores", element: guarded("sellers", "/vendedores", page(() => import("@/features/sellers/page"), <SellersSkeleton />)) },
      { path: "vendedores/:sellerId/:tab?", element: guarded("sellers", "/vendedores", page(() => import("@/features/sellers/detail-page"), <SellerDetailSkeleton />)) },
      { path: "reportes", element: guarded("reports", "/reportes", page(() => import("@/features/reports/page"), <ReportsSkeleton />)) },
      { path: "configuracion", element: page(() => import("@/features/settings/page"), <SettingsSkeleton />) },
      { path: "componentes", element: page(() => import("@/features/components/page")) },
      { path: "*", element: <Navigate to="/hoy" replace /> },
    ],
  },
])
