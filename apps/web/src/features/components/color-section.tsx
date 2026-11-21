import { Section } from "@/components/domain/page-header"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import copy from "./copy.json"

type Intent = keyof typeof copy.color.intents

// Clases completas para que Tailwind las detecte; nada de colores sueltos.
const INTENTS: { id: Intent; solid: string; soft: string; ink: string }[] = [
  { id: "primary", solid: "bg-primary", soft: "bg-muted", ink: "bg-foreground" },
  { id: "accept", solid: "bg-accept", soft: "bg-accept-soft", ink: "bg-accept-ink" },
  { id: "reject", solid: "bg-reject", soft: "bg-reject-soft", ink: "bg-reject-ink" },
  { id: "delete", solid: "bg-delete", soft: "bg-delete-soft", ink: "bg-delete-ink" },
  { id: "edit", solid: "bg-edit", soft: "bg-edit-soft", ink: "bg-edit-ink" },
  { id: "warning", solid: "bg-warning", soft: "bg-warning-soft", ink: "bg-warning-ink" },
  { id: "neutral", solid: "bg-neutral", soft: "bg-muted", ink: "bg-muted-foreground" },
]

const SERIES = ["bg-series-1", "bg-series-2", "bg-series-3", "bg-series-4", "bg-series-5"]

const SURFACES = [
  { token: "background", cls: "bg-background" },
  { token: "card", cls: "bg-card" },
  { token: "surface-1", cls: "bg-surface-1" },
  { token: "surface-2", cls: "bg-surface-2" },
  { token: "surface-3", cls: "bg-surface-3" },
  { token: "muted", cls: "bg-muted" },
  { token: "border", cls: "bg-border" },
  { token: "muted-foreground", cls: "bg-muted-foreground" },
]

function Chip({ cls, token, label }: { cls: string; token: string; label?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <i className={cn("block h-9 rounded-md border border-border/60", cls)} aria-hidden="true" />
      <span className="font-mono text-[0.6875rem] leading-tight break-words text-muted-foreground">
        {label && <span className="font-sans text-foreground">{label}<br /></span>}
        {token}
      </span>
    </div>
  )
}

export function ColorSection() {
  const c = copy.color
  return (
    <Section title={c.title} description={c.description}>
      <Card className="gap-5 p-5">
        <div>
          <h3 className="text-sm font-medium">{c.actions}</h3>
          <p className="text-[0.8125rem] text-muted-foreground">{c.actionsHint}</p>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-5 gap-y-4">
          {INTENTS.map(i => (
            <div key={i.id} className="flex flex-col gap-2">
              <span className="text-[0.8125rem] font-medium">{c.intents[i.id]}</span>
              <div className="grid grid-cols-3 gap-1.5">
                <Chip cls={i.solid} token={i.id} label={c.solid} />
                <Chip cls={i.soft} token={i.id === "primary" || i.id === "neutral" ? "muted" : `${i.id}-soft`} label={c.soft} />
                <Chip cls={i.ink} token={`${i.id}-ink`} label={c.ink} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-4 p-5">
          <div>
            <h3 className="text-sm font-medium">{c.series}</h3>
            <p className="text-[0.8125rem] text-muted-foreground">{c.seriesHint}</p>
          </div>
          <div className="grid grid-cols-5 gap-3">
            {SERIES.map((cls, k) => (
              <Chip key={cls} cls={cls} token={`series-${k + 1}`} />
            ))}
          </div>
        </Card>
        <Card className="gap-4 p-5">
          <div>
            <h3 className="text-sm font-medium">{c.surfaces}</h3>
            <p className="text-[0.8125rem] text-muted-foreground">{c.surfacesHint}</p>
          </div>
          <div className="grid grid-cols-4 gap-3">
            {SURFACES.map(s => (
              <Chip key={s.token} cls={s.cls} token={s.token} />
            ))}
          </div>
        </Card>
      </div>
    </Section>
  )
}
