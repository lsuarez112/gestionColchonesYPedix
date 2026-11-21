import { useSearchParams } from "react-router"
import { PageHeader } from "@/components/domain/page-header"
import { SmoothTab } from "@/components/kokonutui/smooth-tab"
import { ActivitySection } from "./activity-section"
import { AlertsSection } from "./alerts-section"
import copy from "./copy.json"
import { NoticesSection } from "./notices-section"
import { SellersSection } from "./sellers-section"
import { useConfig } from "./use-config"
import { UsersSection } from "./users-section"

/** Valores de `?seccion=` (en español, los ve el usuario) y su sección. */
const SECTIONS = [
  { slug: "vendedores", id: "sellers" },
  { slug: "alertas", id: "alerts" },
  { slug: "avisos", id: "notices" },
  { slug: "usuarios", id: "users" },
  { slug: "actividad", id: "activity" },
] as const

export default function Page() {
  const config = useConfig()
  const [params, setParams] = useSearchParams()
  const current = SECTIONS.find(s => s.slug === params.get("seccion")) ?? SECTIONS[0]

  const choose = (slug: string) =>
    setParams(prev => {
      const next = new URLSearchParams(prev)
      if (slug === SECTIONS[0].slug) next.delete("seccion")
      else next.set("seccion", slug)
      return next
    }, { replace: true })

  return (
    <div>
      <PageHeader title={copy.title} description={copy.description} />
      <SmoothTab
        label={copy.sectionsLabel}
        value={current.slug}
        onChange={choose}
        className="gap-5"
        items={[
          { id: "vendedores", title: copy.sections.sellers, content: <SellersSection config={config} /> },
          { id: "alertas", title: copy.sections.alerts, content: <AlertsSection config={config} /> },
          { id: "avisos", title: copy.sections.notices, content: <NoticesSection config={config} /> },
          { id: "usuarios", title: copy.sections.users, content: <UsersSection config={config} /> },
          { id: "actividad", title: copy.sections.activity, content: <ActivitySection config={config} /> },
        ]}
      />
      <p className="mt-6 text-xs text-muted-foreground">{copy.localNote}</p>
    </div>
  )
}
