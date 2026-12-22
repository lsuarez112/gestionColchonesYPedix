import { type FormEvent, useState } from "react"
import { CURRENT_USER_ID, getUsers, request, useData } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { TextField } from "@/components/domain/text-field"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import { currentUser, saveSeparateLines } from "@/lib/session"
import { saveTours, toursState } from "@/lib/tours"
import { AlertsCard } from "./alerts-card"
import { SwitchField } from "./form-dialog"
import copy from "./copy.json"

const t = copy.account

export function AccountSection() {
  const me = useData(getUsers).find(u => u.id === CURRENT_USER_ID)
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setSaving(true)
    try {
      await request("POST", "/auth/password", { current: data.get("current"), next: data.get("next") })
      form.reset()
      toast.success(t.saved, { description: t.savedDescription })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    // Teléfono: una debajo de otra; pantalla ancha: lado a lado.
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <ContentCard title={t.title} description={me && `${me.name} · ${me.email}`} bodyClassName="max-h-none">
        <form onSubmit={submit}>
          {/* Le dice al gestor de contraseñas de qué cuenta es la nueva. */}
          <input type="text" name="username" autoComplete="username" value={me?.email ?? ""} readOnly hidden />
          <FieldGroup className="gap-4">
            <TextField id="current-password" name="current" type="password" label={t.current} autoComplete="current-password" enterKeyHint="next" required />
            <TextField id="new-password" name="next" type="password" label={t.next} hint={t.nextHint} autoComplete="new-password" enterKeyHint="done" minLength={10} maxLength={200} required />
            <Button type="submit" variant="primary" className="self-end max-md:h-11 max-md:self-stretch" disabled={saving}>{saving ? copy.saving : t.submit}</Button>
          </FieldGroup>
        </form>
      </ContentCard>
      {can("orders") && <AlertsCard />}
      {can("orders", "edit") && <OrdersCard />}
      <ToursCard />
    </div>
  )
}

function OrdersCard() {
  const [on, setOn] = useState(() => !!currentUser()?.separateLines)
  const to = t.orders
  return (
    <ContentCard title={to.title} description={to.description} bodyClassName="max-h-none">
      <SwitchField label={to.separate} hint={to.separateHint} checked={on} onCheckedChange={next => { setOn(next); void saveSeparateLines(next) }} />
    </ContentCard>
  )
}

function ToursCard() {
  const [on, setOn] = useState(() => !toursState().off)
  const tt = t.tours
  return (
    <ContentCard title={tt.title} description={tt.description} bodyClassName="max-h-none">
      <SwitchField label={tt.auto} hint={tt.autoHint} checked={on} onCheckedChange={next => { setOn(next); void saveTours({ off: !next }) }} />
    </ContentCard>
  )
}
