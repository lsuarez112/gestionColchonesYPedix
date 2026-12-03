import { BellRing, ChevronDown, Clock, EyeOff } from "lucide-react"
import type { AlertField, FieldGroup } from "@/api/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { fill, formatDayMonth, formatSignedPercent } from "@/lib/format"
import { isSilenced } from "@/lib/metrics"
import { cn } from "@/lib/utils"
import { addDays, diffWords } from "./alert-utils"
import copy from "./copy.json"

const t = copy.fields

/** Un color por tipo de diferencia: precio y stock (error), nombre y categoría (warning), imagen y descripción (info). */
export const TYPE_VARIANT: Record<FieldGroup, "error" | "warning" | "info"> = { 1: "error", 2: "warning", 3: "info" }

/** Valor de la tienda con lo que cambió resaltado; en textos largos, la diferencia palabra por palabra. */
function SellerValue({ field, silenced }: { field: AlertField; silenced: boolean }) {
  const long = Math.max(field.master.length, field.seller.length) >= 30
  const parts = long && !silenced ? diffWords(field.master, field.seller) : null
  if (parts) {
    return (
      <span className="leading-relaxed">
        {parts.map((p, i) => (
          <span key={i}>
            {i > 0 && " "}
            {p.kind === "same" ? p.text : p.kind === "del" ? <del className="text-muted-foreground decoration-delete-ink/70">{p.text}</del> : <ins className="rounded-sm bg-warning-soft px-0.5 text-warning-ink no-underline">{p.text}</ins>}
          </span>
        ))}
      </span>
    )
  }
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <mark className={cn("rounded-sm px-1", silenced ? "bg-transparent text-inherit" : "bg-warning-soft text-warning-ink")}>{field.seller}</mark>
      {field.pricePct != null && !silenced && <span className="text-xs text-muted-foreground tabular-nums">{formatSignedPercent(field.pricePct)}</span>}
    </span>
  )
}

/** Fila de un campo distinto: tipo, valor de la master, valor del vendedor y la decisión (ignorar, posponer o volver a alertar). */
export function FieldRow({ field, label, group, snoozeDays, onSilence, onRestore }: {
  field: AlertField
  label: string
  group: FieldGroup
  snoozeDays: number
  onSilence: (kind: "ignore" | "snooze") => void
  onRestore: () => void
}) {
  const silenced = isSilenced(field)
  const muted = silenced ? "text-muted-foreground" : ""
  const long = Math.max(field.master.length, field.seller.length) >= 30
  return (
    <div className="grid gap-x-4 gap-y-1.5 px-3 py-3 sm:grid-cols-[9.5rem_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start">
      <div>
        <Badge variant={silenced ? "neutral" : TYPE_VARIANT[group]}>{label}</Badge>
      </div>
      <div className={cn("min-w-0 text-[0.8125rem] break-words", !long && "tabular-nums", muted)}>
        <span className="mb-0.5 block text-xs text-muted-foreground sm:hidden">{t.master}</span>
        {field.master}
      </div>
      <div className={cn("min-w-0 text-[0.8125rem] break-words", !long && "tabular-nums", muted)}>
        <span className="mb-0.5 block text-xs text-muted-foreground sm:hidden">{t.seller}</span>
        <SellerValue field={field} silenced={silenced} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:justify-end">
        {silenced ? (
          <>
            <span className="text-xs text-muted-foreground">
              {field.ignored ? t.ignoredLabel : fill(t.snoozedLabel, { date: formatDayMonth(addDays(field.snoozedDays ?? 0)) })}
            </span>
            <Button variant="warning-soft" size="sm" onClick={onRestore}>
              <BellRing />
              {t.alertAgain}
            </Button>
          </>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="delete-soft" size="sm" aria-label={`${t.ignore} ${label}`} />}>
              <EyeOff />
              {t.ignore}
              <ChevronDown data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuItem className="items-start gap-2.5 py-2 text-delete-ink" onClick={() => onSilence("ignore")}>
                <EyeOff className="mt-0.5" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{t.ignoreUntilChange}</span>
                  <span className="text-xs text-muted-foreground">{t.ignoreUntilChangeHint}</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem className="items-start gap-2.5 py-2 text-warning-ink" onClick={() => onSilence("snooze")}>
                <Clock className="mt-0.5" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{fill(t.snooze, { days: snoozeDays })}</span>
                  <span className="text-xs text-muted-foreground">{fill(t.snoozeHint, { date: formatDayMonth(addDays(snoozeDays)) })}</span>
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  )
}
