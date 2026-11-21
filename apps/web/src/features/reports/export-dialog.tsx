import { useMemo } from "react"
import { Download, FileX } from "lucide-react"
import type { Order, Seller, Settings } from "@/api/types"
import { EmptyState } from "@/components/domain/empty-state"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { plural } from "@/lib/format"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { Choice } from "./choice"
import copy from "./copy.json"
import {
  ALL_SELLERS, buildReport, downloadCsv, EXPORT_GROUPS, EXPORT_PERIODS, REPORT_TYPES,
  type ExportGroup, type ExportOptions, type ExportPeriod, type ReportType,
} from "./export-report"
import { fill, formatNumericDate, isoDate, type ReportData } from "./report-data"

const d = copy.dialog

/** Un solo diálogo arma todos los reportes: cada botón "Exportar" lo abre con lo que se está viendo ya elegido. */
export function ExportDialog({ open, onOpenChange, options, onChange, orders, sellers, settings, data }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: ExportOptions
  onChange: (options: ExportOptions) => void
  orders: Order[]
  sellers: Seller[]
  settings: Settings
  data: ReportData
}) {
  const set = <K extends keyof ExportOptions>(key: K, value: ExportOptions[K]) => onChange({ ...options, [key]: value })
  const report = useMemo(
    () => (open ? buildReport(orders, sellers, settings, options, data.today, data.firstDay) : null),
    [open, orders, sellers, settings, options, data.today, data.firstDay],
  )
  const rows = report ? report.lines.length - 1 : 0
  const download = () => {
    if (!report || rows < 1) return
    downloadCsv(report.fileName, report.lines)
    onOpenChange(false)
    toast.success(d.downloaded, { description: report.fileName })
  }

  const periodOptions = EXPORT_PERIODS.map(p => ({ value: p, label: d.periods[p] }))
  const sellerOptions = [{ value: ALL_SELLERS, label: d.allSellers }, ...sellers.map(s => ({ value: s.id, label: s.name }))]
  const groupOptions = EXPORT_GROUPS.map(g => ({ value: g, label: d.groups[g] }))
  const dateLimits = { min: isoDate(data.firstDay), max: isoDate(data.today) }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{d.title}</DialogTitle>
          <DialogDescription>{d.description}</DialogDescription>
        </DialogHeader>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[0.8125rem] font-medium">{d.type}</legend>
          {REPORT_TYPES.map(type => {
            const checked = options.type === type
            return (
              <label
                key={type}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  checked ? "border-primary bg-muted" : "hover:bg-muted/60",
                )}
              >
                <input
                  type="radio"
                  name="report-type"
                  value={type}
                  checked={checked}
                  onChange={() => set("type", type as ReportType)}
                  autoFocus={checked}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <b className="text-[0.8125rem] font-medium">{d.types[type].name}</b>
                  <span className="text-xs text-muted-foreground">{d.types[type].help}</span>
                </span>
              </label>
            )
          })}
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel>{d.period}</FieldLabel>
            <Choice label={d.period} value={options.period} onChange={v => set("period", v as ExportPeriod)} options={periodOptions} className="w-full" />
          </Field>
          <Field>
            <FieldLabel>{d.seller}</FieldLabel>
            <Choice label={d.seller} value={options.sellerId} onChange={v => set("sellerId", v)} options={sellerOptions} className="w-full" />
          </Field>
          {options.type === "time" && (
            <Field>
              <FieldLabel>{d.group}</FieldLabel>
              <Choice label={d.group} value={options.group} onChange={v => set("group", v as ExportGroup)} options={groupOptions} className="w-full" />
            </Field>
          )}
          {options.period === "dates" && (
            <>
              <Field>
                <FieldLabel htmlFor="export-from">{d.from}</FieldLabel>
                <Input id="export-from" type="date" {...dateLimits} value={options.from} onChange={e => set("from", e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="export-to">{d.to}</FieldLabel>
                <Input id="export-to" type="date" {...dateLimits} value={options.to} onChange={e => set("to", e.target.value)} />
              </Field>
            </>
          )}
        </div>

        {report && (rows < 1
          ? <EmptyState size="sm" icon={FileX} title={copy.empty.export.title} description={copy.empty.export.description} />
          : (
            <p className="text-[0.8125rem] text-muted-foreground" aria-live="polite">
              {fill(d.summary, {
                rows: plural(rows, d.rows[0], d.rows[1]),
                orders: plural(report.orders, d.orders[0], d.orders[1]),
                range: +report.from === +report.to ? formatNumericDate(report.from) : fill(d.range, { from: formatNumericDate(report.from), to: formatNumericDate(report.to) }),
              })}
            </p>
          ))}

        <DialogFooter>
          <Button variant="neutral" onClick={() => onOpenChange(false)}>{d.cancel}</Button>
          <Button variant="primary" onClick={download} disabled={rows < 1}>
            <Download data-icon="inline-start" />
            {d.download}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
