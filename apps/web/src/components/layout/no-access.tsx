import type { ReactNode } from "react"
import { Lock } from "lucide-react"
import type { Module } from "@/api"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { can } from "@/lib/permissions"
import { NAV } from "./navigation"

/** Muestra la pantalla solo si el usuario puede ver su módulo; si no, el aviso (por ejemplo, al abrir un enlace). */
export function RequireModule({ module, title, children }: { module: Module; title: string; children: ReactNode }) {
  if (can(module)) return children
  return (
    <>
      <PageHeader title={title} />
      <EmptyState icon={Lock} title={NAV.noAccess.title} description={NAV.noAccess.description} action={{ label: NAV.noAccess.action, to: "/hoy" }} />
    </>
  )
}
