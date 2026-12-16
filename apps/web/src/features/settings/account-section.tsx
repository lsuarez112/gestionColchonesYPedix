import { type FormEvent, useState } from "react"
import { CURRENT_USER_ID, getUsers, request, useData } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { TextField } from "@/components/domain/text-field"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { can } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import { AlertsCard } from "./alerts-card"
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
    <div className="flex flex-col gap-4">
      <ContentCard title={t.title} description={me && `${me.name} · ${me.email}`} bodyClassName="max-h-none" className="max-w-md">
        <form onSubmit={submit}>
          {/* Le dice al gestor de contraseñas de qué cuenta es la nueva. */}
          <input type="text" name="username" autoComplete="username" value={me?.email ?? ""} readOnly hidden />
          <FieldGroup className="gap-4">
            <TextField id="current-password" name="current" type="password" label={t.current} autoComplete="current-password" enterKeyHint="next" required />
            <TextField id="new-password" name="next" type="password" label={t.next} hint={t.nextHint} autoComplete="new-password" enterKeyHint="done" minLength={10} maxLength={200} required />
            <Button type="submit" variant="primary" className="h-11" disabled={saving}>{saving ? copy.saving : t.submit}</Button>
          </FieldGroup>
        </form>
      </ContentCard>
      {can("orders") && <AlertsCard />}
    </div>
  )
}
