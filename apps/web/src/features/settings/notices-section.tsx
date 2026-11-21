import { useOrders } from "@/lib/order-edits"
import { useRef, useState } from "react"
import { getAlerts, getCatalog, getSellers, useData } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { formatCurrency, formatDuration } from "@/lib/format"
import { pendingOrders, unresolvedFields, waitMinutes } from "@/lib/metrics"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { NumberField, SelectField, SettingGroup, SettingRow } from "./setting-controls"
import { fill, formatNumber, type Config } from "./use-config"

const t = copy.notices

export function NoticesSection({ config }: { config: Config }) {
  const { settings, users, setSetting } = config

  const recipients = [{ value: "all", label: t.outside.recipientAll }, ...users.map(u => ({ value: u.id, label: u.name }))]
  const switchMessage = (label: string, on: boolean) => `${label}: ${on ? copy.on : copy.off}`

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <ContentCard title={t.outside.title} description={t.outside.description} bodyClassName="max-h-none" className="xl:col-span-2">
        <SettingGroup>
          <div className="grid gap-5 lg:grid-cols-2 lg:gap-x-10">
            <SettingRow id="notify-pending" title={t.outside.pending} help={t.outside.pendingHelp}>
              <span className="flex items-center gap-3">
                <NumberField
                  value={settings.waitThresholdHours}
                  unit={copy.alerts.unitHours}
                  label={t.outside.pendingHours}
                  onCommit={v => setSetting("waitThresholdHours", v, { message: fill(t.outside.pendingToast, { value: formatNumber(v) }) })}
                />
                <Switch
                  id="notify-pending"
                  aria-label={t.outside.pendingSwitch}
                  checked={settings.notifyPendingOrders}
                  onCheckedChange={on => setSetting("notifyPendingOrders", on, { message: switchMessage(t.outside.pendingSwitch, on) })}
                />
              </span>
            </SettingRow>
            <SettingRow id="notify-offline" title={t.outside.offline} help={fill(t.outside.offlineHelp, { hours: formatNumber(settings.offlineAfterHours) })}>
              <Switch
                id="notify-offline"
                aria-label={t.outside.offlineSwitch}
                checked={settings.notifyOffline}
                onCheckedChange={on => setSetting("notifyOffline", on, { message: switchMessage(t.outside.offlineSwitch, on) })}
              />
            </SettingRow>
            <SettingRow id="channel" title={t.outside.channel} help={t.outside.channelHelp}>
              <SelectField
                id="channel"
                label={t.outside.channel}
                value={settings.channel}
                options={Object.entries(t.outside.channelOptions).map(([value, label]) => ({ value, label }))}
                onChange={v => setSetting("channel", v, { message: `${t.outside.channel}: ${t.outside.channelOptions[v as keyof typeof t.outside.channelOptions]}` })}
              />
            </SettingRow>
            <SettingRow id="recipient" title={t.outside.recipient} help={t.outside.recipientHelp}>
              <SelectField
                id="recipient"
                label={t.outside.recipient}
                value={settings.recipient}
                options={recipients}
                onChange={v => setSetting("recipient", v, { message: `${t.outside.recipient}: ${recipients.find(r => r.value === v)?.label ?? v}` })}
              />
            </SettingRow>
            <SettingRow id="digest" title={t.outside.digest} help={t.outside.digestHelp}>
              <Switch
                id="digest"
                aria-label={t.outside.digestSwitch}
                checked={settings.emailDigest}
                onCheckedChange={on => setSetting("emailDigest", on, { message: switchMessage(t.outside.digestSwitch, on) })}
              />
            </SettingRow>
            <SettingRow id="email" title={t.outside.email} help={t.outside.emailHelp}>
              <EmailField
                key={settings.email}
                value={settings.email}
                onCommit={v => setSetting("email", v, { message: fill(t.outside.emailSaved, { value: v }) })}
              />
            </SettingRow>
          </div>
        </SettingGroup>
      </ContentCard>

      <AlertTemplate config={config} />
      <OrderTemplate config={config} />
    </div>
  )
}

/** Correo: se confirma al salir del campo; si no es válido, vuelve al anterior. */
function EmailField({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  const done = (input: HTMLInputElement) => {
    if (!input.validity.valid || !draft.trim()) {
      toast.error(t.outside.emailInvalid)
      setDraft(value)
      return
    }
    onCommit(draft.trim())
  }
  return (
    <Input
      id="email"
      type="email"
      name="email"
      autoComplete="email"
      value={draft}
      placeholder={t.outside.emailPlaceholder}
      aria-label={t.outside.email}
      className="w-full md:w-72!"
      onChange={e => setDraft(e.target.value)}
      onBlur={e => done(e.currentTarget)}
      onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur() }}
    />
  )
}

type Markers = Record<string, string>

/** Plantilla del aviso por diferencias de catálogo (la usa Alertas). */
function AlertTemplate({ config }: { config: Config }) {
  const alerts = useData(getAlerts)
  const catalog = useData(getCatalog)
  const sellers = useData(getSellers)
  const { settings, setSetting } = config

  // Ejemplo con datos reales: la primera alerta abierta y su vendedor.
  const label = new Map(catalog.fields.map(f => [f.id, f.label]))
  const sample = alerts.find(a => unresolvedFields(a, settings).length)
  const seller = sample && sellers.find(s => s.id === sample.sellerId)
  const values: Record<string, string> | null = sample && seller ? {
    contact: seller.contactName.split(" ")[0],
    seller: seller.name,
    differences: [
      fill(t.templates.diffProduct, { product: sample.productName, sku: sample.sku }),
      ...unresolvedFields(sample, settings).map(f => fill(t.templates.diffLine, { field: label.get(f.field) ?? f.field, master: f.master, seller: f.seller })),
    ].join("\n"),
  } : null

  return (
    <TemplateCard
      copyBlock={t.templates.alert}
      markers={t.templates.alertMarkers}
      saved={settings.alertTemplate}
      values={values}
      id="alert-template"
      onSave={text => setSetting("alertTemplate", text, { message: t.templates.saved, log: fill(t.templates.savedLog, { name: t.templates.alertName }) })}
    />
  )
}

/** Plantilla del aviso por un pedido sin confirmar. */
function OrderTemplate({ config }: { config: Config }) {
  const orders = useOrders()
  const sellers = useData(getSellers)
  const { settings, setSetting } = config

  const order = pendingOrders(orders)[0]
  const seller = order && sellers.find(s => s.id === order.sellerId)
  const values: Record<string, string> | null = order && seller ? {
    contact: seller.contactName.split(" ")[0],
    seller: seller.name,
    order: order.number,
    customer: order.customerName,
    total: formatCurrency(order.total),
    wait: formatDuration(waitMinutes(order)),
  } : null

  return (
    <TemplateCard
      copyBlock={t.templates.order}
      markers={t.templates.orderMarkers}
      saved={settings.orderTemplate}
      values={values}
      id="order-template"
      onSave={text => setSetting("orderTemplate", text, { message: t.templates.saved, log: fill(t.templates.savedLog, { name: t.templates.orderName }) })}
    />
  )
}

function TemplateCard({ id, copyBlock, markers, saved, values, onSave }: {
  id: string
  copyBlock: { title: string; description: string; label: string }
  markers: Markers
  saved: string
  values: Record<string, string> | null
  onSave: (text: string) => void
}) {
  // Se vuelve a montar si cambia el texto guardado desde afuera (Deshacer).
  return <TemplateEditor key={saved} {...{ id, copyBlock, markers, saved, values, onSave }} />
}

function TemplateEditor({ id, copyBlock, markers, saved, values, onSave }: {
  id: string
  copyBlock: { title: string; description: string; label: string }
  markers: Markers
  saved: string
  values: Record<string, string> | null
  onSave: (text: string) => void
}) {
  const [draft, setDraft] = useState(saved)
  const ref = useRef<HTMLTextAreaElement>(null)
  const dirty = draft !== saved && draft.trim() !== ""

  // El marcador se pone donde estaba el cursor y el foco vuelve al campo.
  const insert = (key: string) => {
    const el = ref.current
    const token = `{${key}}`
    const start = el?.selectionStart ?? draft.length, end = el?.selectionEnd ?? draft.length
    setDraft(draft.slice(0, start) + token + draft.slice(end))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const preview = draft.replace(/\{(\w+)\}/g, (m, k: string) => values?.[k] ?? m)

  return (
    <ContentCard
      title={copyBlock.title}
      description={copyBlock.description}
      bodyClassName="max-h-none"
      actions={
        <>
          <Button variant="neutral" size="sm" disabled={draft === saved} onClick={() => setDraft(saved)}>{t.templates.discard}</Button>
          <Button variant="primary" size="sm" disabled={!dirty} onClick={() => onSave(draft.trim())}>{t.templates.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field>
          <FieldLabel htmlFor={id}>{copyBlock.label}</FieldLabel>
          <Textarea id={id} ref={ref} value={draft} onChange={e => setDraft(e.target.value)} rows={7} className="resize-y text-[0.8125rem] md:text-[0.8125rem]" />
        </Field>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{t.templates.markers}</p>
          <p className="text-[0.8125rem] text-muted-foreground">{t.templates.markersHelp}</p>
          <ul className="flex flex-col gap-1.5">
            {Object.entries(markers).map(([key, help]) => (
              <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Button variant="outline" size="xs" className="font-mono" onClick={() => insert(key)}>{`{${key}}`}</Button>
                <span className="text-[0.8125rem] text-muted-foreground">{help}</span>
              </li>
            ))}
          </ul>
        </div>

        <Field>
          <FieldLabel>{t.templates.preview}</FieldLabel>
          <FieldDescription>{values ? t.templates.previewHelp : t.templates.previewNone}</FieldDescription>
          <div className="rounded-lg bg-muted p-3 text-[0.8125rem] leading-relaxed whitespace-pre-wrap" role="region" aria-label={t.templates.preview}>
            {preview}
          </div>
        </Field>
      </div>
    </ContentCard>
  )
}
