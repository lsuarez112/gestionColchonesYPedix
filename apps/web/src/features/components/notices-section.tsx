import { CircleCheck, TriangleAlert, WifiOff } from "lucide-react"
import { EmptyState } from "@/components/domain/empty-state"
import { Section } from "@/components/domain/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import copy from "./copy.json"

export function NoticesSection() {
  const n = copy.notices
  return (
    <Section title={n.title} description={n.description}>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <Alert variant="destructive" className="flex flex-wrap items-center gap-x-3 gap-y-2 *:[svg]:row-span-1">
            <WifiOff />
            <div className="min-w-0 flex-1">
              <AlertTitle>{n.offlineTitle}</AlertTitle>
              <AlertDescription>{n.offlineBody}</AlertDescription>
            </div>
            <Button variant="delete-soft" size="sm">{n.offlineAction}</Button>
          </Alert>
          <Alert className="border-warning/45 bg-warning-soft text-warning-ink *:data-[slot=alert-description]:text-warning-ink/90">
            <TriangleAlert />
            <AlertTitle>{n.warningTitle}</AlertTitle>
            <AlertDescription>{n.warningBody}</AlertDescription>
          </Alert>
        </div>
        {/* Estado vacío estándar: al pasar por la acción, la tarjeta de adelante sube y las de atrás se abren */}
        <Card className="py-0">
          <EmptyState tone="success" icon={CircleCheck} title={n.emptyTitle} description={n.emptyBody} action={{ label: n.emptyAction, to: "/pedidos" }} />
        </Card>
      </div>
    </Section>
  )
}
