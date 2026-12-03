import { useRouteError } from "react-router"
import { RefreshCw, WifiOff } from "lucide-react"
import { EmptyState } from "@/components/domain/empty-state"

/** Lo que se ve si una pantalla no pudo abrir: casi siempre, sin señal o la API reiniciándose. */
export function RouteError() {
  const error = useRouteError()
  return (
    <main className="grid min-h-dvh place-items-center">
      <EmptyState
        icon={WifiOff}
        tone="warning"
        title="No se pudo abrir la pantalla"
        description={error instanceof Error ? error.message : undefined}
        action={{ label: "Reintentar", icon: RefreshCw, onClick: () => window.location.reload() }}
      />
    </main>
  )
}
