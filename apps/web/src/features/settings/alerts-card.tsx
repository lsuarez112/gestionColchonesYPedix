import { useState } from "react"
import { BellRing } from "lucide-react"
import { ContentCard } from "@/components/domain/content-card"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Choice, FormField } from "@/components/domain/form-fields"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { canVibrate, enableSystemAlerts, ringBell, setAlertSettings, systemPermission, TONES, useAlertSettings, VOLUMES, type Tone, type Volume } from "@/lib/order-alerts"
import copy from "./copy.json"
import { SwitchField } from "./form-dialog"

const t = copy.alerts

/** Cómo avisa este equipo que entró un pedido. */
export function AlertsCard() {
  const { sound, tone, volume, vibrate, system } = useAlertSettings()
  const [permission, setPermission] = useState(systemPermission)
  const unavailable = permission === "denied" || permission === "unsupported"

  const toggleSystem = async (on: boolean) => {
    if (!on) return setAlertSettings({ system: false })
    await enableSystemAlerts()
    setPermission(systemPermission())
  }

  return (
    <ContentCard
      title={t.title}
      description={t.description}
      bodyClassName="max-h-none"
      actions={<Button variant="neutral" className="max-md:h-11" onClick={() => ringBell()}><BellRing />{t.test}</Button>}
    >
      <FieldGroup className="gap-4">
        <SwitchField label={t.sound} hint={t.soundHint} checked={sound} onCheckedChange={on => setAlertSettings({ sound: on })} />
        {sound && (
          <div className="flex flex-col gap-4 border-l-2 pl-4">
            {/* Al elegir se escucha, sin tener que tocar Probar. */}
            <FormField id="alert-tone" label={t.tone}>
              <Choice<Tone>
                id="alert-tone"
                className="w-full max-md:data-[size=default]:h-11"
                value={tone}
                onChange={next => { setAlertSettings({ tone: next }); ringBell(next, volume) }}
                options={TONES.map(value => ({ value, label: t.tones[value] }))}
              />
            </FormField>
            <FormField id="alert-volume" label={t.volume}>
              <ToggleGroup
                id="alert-volume"
                variant="outline"
                spacing={0}
                className="w-full"
                value={[volume]}
                onValueChange={v => { const next = v[0] as Volume | undefined; if (next) { setAlertSettings({ volume: next }); ringBell(tone, next) } }}
                aria-label={t.volume}
              >
                {VOLUMES.map(v => <ToggleGroupItem key={v} value={v} className="flex-1 max-md:h-11">{t.volumes[v]}</ToggleGroupItem>)}
              </ToggleGroup>
            </FormField>
          </div>
        )}
        {canVibrate() && <SwitchField label={t.vibrate} hint={t.vibrateHint} checked={vibrate} onCheckedChange={on => { setAlertSettings({ vibrate: on }); if (on) navigator.vibrate([200, 100, 200]) }} />}
        <SwitchField
          label={t.system}
          hint={permission === "denied" ? t.denied : permission === "unsupported" ? t.unsupported : t.systemHint}
          checked={system && permission === "granted"}
          disabled={unavailable}
          onCheckedChange={on => void toggleSystem(on)}
        />
      </FieldGroup>
    </ContentCard>
  )
}
