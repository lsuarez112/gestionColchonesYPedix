import { useState } from "react"
import { BellRing } from "lucide-react"
import { ContentCard } from "@/components/domain/content-card"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { enableSystemAlerts, ringBell, setAlertSettings, systemPermission, useAlertSettings } from "@/lib/order-alerts"
import copy from "./copy.json"
import { SwitchField } from "./form-dialog"

const t = copy.alerts

/** Cómo avisa este equipo que entró un pedido. */
export function AlertsCard() {
  const { sound, system } = useAlertSettings()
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
      className="max-w-md"
      actions={<Button variant="neutral" className="max-md:h-11" onClick={ringBell}><BellRing />{t.test}</Button>}
    >
      <FieldGroup className="gap-4">
        <SwitchField label={t.sound} hint={t.soundHint} checked={sound} onCheckedChange={on => setAlertSettings({ sound: on })} />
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
