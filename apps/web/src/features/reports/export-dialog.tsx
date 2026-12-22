import { useMemo, useState } from "react"
import { Download, FileX } from "lucide-react"
import type { Order, Seller, Settings } from "@/api/types"
import { EmptyState } from "@/components/domain/empty-state"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { fill, plural } from "@/lib/format"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { Choice } from "@/components/domain/form-fields"
import { PanelBody, PanelDialog, PanelFooter, PanelHeader } from "@/features/stock/panel-dialog"
import copy from "./copy.json"
import { downloadReport, EXPORT_FORMATS, FILE_EXTENSION, type ExportFormat } from "./export-files"
import {
  ALL_SELLERS, buildReport, EXPORT_GROUPS, EXPORT_PERIODS, rangeLabel, REPORT_TYPES,
  type ExportGroup, type ExportOptions, type ExportPeriod, type ReportType,
} from "./export-report"
import { isoDate, type ReportData } from "./report-data"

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
  const rows = report ? report.rows.length : 0
  const [busy, setBusy] = useState(false)
  const download = async () => {
    if (!report || rows < 1) return
    const fileName = `${report.fileName}.${FILE_EXTENSION[options.format]}`
    setBusy(true)
    try {
      await downloadReport(report, options.format, fileName)
      onOpenChange(false)
      toast.success(d.downloaded, { description: fileName })
    } catch {
      toast.error(d.failed, { description: d.failedHelp })
    } finally {
      setBusy(false)
    }
  }

  const periodOptions = EXPORT_PERIODS.map(p => ({ value: p, label: d.periods[p] }))
  const sellerOptions = [{ value: ALL_SELLERS, label: d.allSellers }, ...sellers.map(s => ({ value: s.id, label: s.name }))]
  const groupOptions = EXPORT_GROUPS.map(g => ({ value: g, label: d.groups[g] }))
  const dateLimits = { min: isoDate(data.firstDay), max: isoDate(data.today) }

  return (
    <PanelDialog onClose={() => onOpenChange(false)}>
      {open && <>
        <PanelHeader title={d.title} description={d.description} />
        <PanelBody>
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
            <Choice label={d.period} value={options.period} onChange={v => set("period", v as ExportPeriod)} options={periodOptions} className="w-full max-md:data-[size=default]:h-11" />
          </Field>
          <Field>
            <FieldLabel>{d.seller}</FieldLabel>
            <Choice label={d.seller} value={options.sellerId} onChange={v => set("sellerId", v)} options={sellerOptions} className="w-full max-md:data-[size=default]:h-11" />
          </Field>
          {options.type === "time" && (
            <Field>
              <FieldLabel>{d.group}</FieldLabel>
              <Choice label={d.group} value={options.group} onChange={v => set("group", v as ExportGroup)} options={groupOptions} className="w-full max-md:data-[size=default]:h-11" />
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
          <div className="flex flex-col gap-2 sm:col-span-2">
            <span className="text-[0.8125rem] font-medium">{d.format}</span>
            <ToggleGroup variant="outline" spacing={0} className="w-full" value={[options.format]} onValueChange={v => { if (v[0]) set("format", v[0] as ExportFormat) }} aria-label={d.format}>
              {EXPORT_FORMATS.map(f => <ToggleGroupItem key={f} value={f} className="flex-1 max-md:h-11">{d.formats[f].name}</ToggleGroupItem>)}
            </ToggleGroup>
            <p className="text-xs text-muted-foreground">{d.formats[options.format].help}</p>
          </div>
        </div>

        {report && (rows < 1
          ? <EmptyState size="sm" icon={FileX} title={copy.empty.export.title} description={copy.empty.export.description} />
          : (
            <p className="text-[0.8125rem] text-muted-foreground" aria-live="polite">
              {fill(d.summary, {
                rows: plural(rows, d.rows[0], d.rows[1]),
                orders: plural(report.orders, d.orders[0], d.orders[1]),
                range: rangeLabel(report.from, report.to),
              })}
            </p>
          ))}
        </PanelBody>

        <PanelFooter>
          <Button variant="neutral" onClick={() => onOpenChange(false)}>{d.cancel}</Button>
          <Button variant="primary" onClick={download} disabled={rows < 1 || busy}>
            <Download data-icon="inline-start" />
            {busy ? d.preparing : fill(d.download, { format: d.formats[options.format].name })}
          </Button>
        </PanelFooter>
      </>}
    </PanelDialog>
  )
}
