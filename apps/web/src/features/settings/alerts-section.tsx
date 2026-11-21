import { getCatalog, useData } from "@/api"
import type { FieldGroup } from "@/api/types"
import { ContentCard } from "@/components/domain/content-card"
import { Switch } from "@/components/ui/switch"
import copy from "./copy.json"
import { NumberField, SelectField, SettingGroup, SettingRow } from "./setting-controls"
import { fill, formatNumber, type Config, type IgnoreExpiry } from "./use-config"

const t = copy.alerts
const options = <T extends Record<string, string>>(map: T) => Object.entries(map).map(([value, label]) => ({ value, label }))

/** Cuándo algo genera una alerta: qué se compara, cada cuánto se lee y qué pasa con lo ignorado o pospuesto. */
export function AlertsSection({ config }: { config: Config }) {
  const catalog = useData(getCatalog)
  const { settings, ignoreExpiry, setField, setSetting, setTolerance, setExpiry } = config
  const groups: FieldGroup[] = [1, 2, 3]

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      {groups.map(group => (
        <ContentCard
          key={group}
          title={catalog.groups[group]}
          description={t.groupHelp[String(group) as keyof typeof t.groupHelp]}
          bodyClassName="max-h-none"
        >
          <SettingGroup>
            {catalog.fields.filter(f => f.group === group).map(f => (
              <SettingRow key={f.id} id={`field-${f.id}`} title={f.label} help={f.description}>
                <Switch
                  id={`field-${f.id}`}
                  aria-label={fill(t.alertBy, { field: f.label })}
                  checked={settings.fields[f.id]}
                  onCheckedChange={on => setField(f.id, on, {
                    message: fill(on ? t.fieldOn : t.fieldOff, { field: f.label }),
                  })}
                />
              </SettingRow>
            ))}
            {group === 1 && (
              <SettingRow id="tolerance" title={t.tolerance.title} help={t.tolerance.help}>
                <NumberField id="tolerance" value={settings.priceTolerancePct} unit="%" label={t.tolerance.title} onCommit={setTolerance} />
              </SettingRow>
            )}
          </SettingGroup>
        </ContentCard>
      ))}

      <ContentCard title={t.reading.title} description={t.reading.description} bodyClassName="max-h-none">
        <SettingGroup>
          <SettingRow id="reread" title={t.reading.reread} help={t.reading.rereadHelp}>
            <SelectField
              id="reread"
              label={t.reading.reread}
              value={String(settings.rereadEveryMinutes)}
              options={options(t.reading.rereadOptions)}
              onChange={v => setSetting("rereadEveryMinutes", Number(v), { message: `${t.reading.reread}: ${t.reading.rereadOptions[v as keyof typeof t.reading.rereadOptions].toLowerCase()}` })}
            />
          </SettingRow>
          <SettingRow id="offline-after" title={t.reading.offline} help={t.reading.offlineHelp}>
            <NumberField
              id="offline-after"
              value={settings.offlineAfterHours}
              unit={t.unitHours}
              label={t.reading.offline}
              onCommit={v => setSetting("offlineAfterHours", v, { message: fill(t.reading.offlineToast, { value: formatNumber(v) }) })}
            />
          </SettingRow>
        </SettingGroup>
      </ContentCard>

      <ContentCard title={t.ignore.title} description={t.ignore.description} bodyClassName="max-h-none">
        <SettingGroup>
          <SettingRow id="expiry" title={t.ignore.expiry} help={t.ignore.expiryHelp}>
            <SelectField id="expiry" label={t.ignore.expiry} value={ignoreExpiry} options={options(t.ignore.expiryOptions)} onChange={v => setExpiry(v as IgnoreExpiry)} />
          </SettingRow>
          <SettingRow id="snooze" title={t.ignore.snooze} help={t.ignore.snoozeHelp}>
            <NumberField
              id="snooze"
              value={settings.snoozeDays}
              unit={t.unitDays}
              label={t.ignore.snooze}
              onCommit={v => setSetting("snoozeDays", v, { message: fill(t.ignore.snoozeToast, { value: formatNumber(v) }) })}
            />
          </SettingRow>
        </SettingGroup>
      </ContentCard>
    </div>
  )
}
