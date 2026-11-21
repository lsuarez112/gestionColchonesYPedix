import { Section } from "@/components/domain/page-header"
import { Card } from "@/components/ui/card"
import copy from "./copy.json"

export function TypographySection() {
  const r = copy.typography.rows
  const rows = [
    { meta: r.pageTitle, className: "text-xl font-semibold tracking-tight" },
    { meta: r.sectionTitle, className: "text-base font-semibold tracking-tight" },
    { meta: r.body, className: "text-sm" },
    { meta: r.secondary, className: "text-[0.8125rem] text-muted-foreground" },
    { meta: r.label, className: "text-xs font-medium" },
    { meta: r.numeric, className: "text-sm tabular-nums" },
    { meta: r.mono, className: "font-mono text-[0.8125rem] tabular-nums" },
  ]
  return (
    <Section title={copy.typography.title} description={copy.typography.description}>
      <Card className="gap-0 divide-y divide-border p-0">
        {rows.map(({ meta, className }) => (
          <div key={meta.name} className="grid gap-1 px-5 py-3.5 sm:grid-cols-[16rem_1fr] sm:items-baseline sm:gap-6">
            <span className="text-xs text-muted-foreground">{meta.name}</span>
            <span className={className}>{meta.sample}</span>
          </div>
        ))}
      </Card>
    </Section>
  )
}
