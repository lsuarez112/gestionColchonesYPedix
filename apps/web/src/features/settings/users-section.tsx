import { useState } from "react"
import { CURRENT_USER_ID, getAccount, mutate, type User, type UserStatus, useData } from "@/api"
import { TextField } from "@/components/domain/text-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatShortDate, initials } from "@/lib/format"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { fill } from "./fill"
import { FormDialog, SwitchField } from "./form-dialog"
import { ItemRow, ListCard } from "./item-list"

const t = copy.users
const d = t.dialog

/** Solo para administradores. */
export function UsersSection() {
  const { users, roles } = useData(getAccount)
  const [editing, setEditing] = useState<User | null>(null)
  const [saving, setSaving] = useState(false)
  const withStatus = (status: UserStatus) => users.filter(u => u.status === status)
  const pending = withStatus("pending")
  const disabled = withStatus("disabled")

  const setStatus = async (user: User, status: UserStatus, title: string, description?: string) => {
    setSaving(true)
    try {
      await mutate("PATCH", `/users/${user.id}`, { status })
      toast.success(fill(title, user), { description })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {pending.length > 0 && (
        <ListCard title={t.pendingTitle} description={t.pendingDescription}>
          <ul className="divide-y">
            {pending.map(user => (
              <ItemRow
                key={user.id}
                leading={<UserAvatar user={user} />}
                name={user.name}
                detail={<>{user.email}<br />{fill(t.registeredAt, { when: formatShortDate(user.createdAt) })}</>}
                actions={
                  <>
                    <Button variant="reject-soft" disabled={saving} aria-label={fill(t.rejectLabel, user)} onClick={() => setStatus(user, "disabled", t.rejected, t.rejectedDescription)}>
                      {t.reject}
                    </Button>
                    <Button variant="accept" disabled={saving} aria-label={fill(t.approveLabel, user)} onClick={() => setStatus(user, "active", t.approved)}>
                      {t.approve}
                    </Button>
                  </>
                }
              />
            ))}
          </ul>
        </ListCard>
      )}

      <ListCard title={t.activeTitle} description={t.activeDescription}>
        <ul className="divide-y">
          {withStatus("active").map(user => {
            const isMe = user.id === CURRENT_USER_ID
            return (
              <ItemRow
                key={user.id}
                leading={<UserAvatar user={user} />}
                name={user.name}
                badge={isMe && <Badge variant="neutral">{t.you}</Badge>}
                detail={
                  <>
                    {user.email}
                    <br />
                    {roles.find(r => r.id === user.role)?.name} · {user.lastSeenAt ? fill(t.lastSeen, { when: formatShortDate(user.lastSeenAt) }) : t.neverSeen}
                  </>
                }
                onEdit={isMe ? undefined : () => setEditing(user)}
              />
            )
          })}
        </ul>
      </ListCard>

      {disabled.length > 0 && (
        <ListCard title={t.disabledTitle}>
          <ul className="divide-y">
            {disabled.map(user => (
              <ItemRow
                key={user.id}
                leading={<UserAvatar user={user} />}
                name={user.name}
                detail={user.email}
                actions={
                  <Button variant="outline" disabled={saving} aria-label={fill(t.reactivateLabel, user)} onClick={() => setStatus(user, "active", t.approved)}>
                    {t.reactivate}
                  </Button>
                }
              />
            ))}
          </ul>
        </ListCard>
      )}

      {editing && <UserDialog user={editing} adminHint={roles.find(r => r.id === "admin")?.description ?? ""} onClosed={() => setEditing(null)} />}
    </div>
  )
}

function UserAvatar({ user }: { user: User }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground" aria-hidden="true">
      {initials(user.name)}
    </span>
  )
}

// Sin los que se confunden al dictarla (l, o, 0, 1). Son 32: el resto de un byte sale parejo.
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"
const randomPassword = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), n => ALPHABET[n % 32]).join("").replace(/(.{4})(?=.)/g, "$1-")

function UserDialog({ user, adminHint, onClosed }: { user: User; adminHint: string; onClosed: () => void }) {
  const [password, setPassword] = useState("")
  const [saved, setSaved] = useState(false)

  const save = async (data: FormData) => {
    await mutate("PATCH", `/users/${user.id}`, {
      role: data.has("admin") ? "admin" : "operations",
      status: data.has("active") ? "active" : "disabled",
      password: password || undefined,
    })
    if (!password) toast.success(d.saved)
    setSaved(!!password)
    return !!password // queda abierto para copiarla
  }

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(password)
    } catch {
      throw new Error(d.copyFailed)
    }
    toast.success(d.copied)
  }

  if (saved) {
    return (
      <FormDialog title={fill(d.savedTitle, user)} description={d.savedDescription} submitLabel={d.copy} cancelLabel={d.close} onSubmit={copyPassword} onClosed={onClosed}>
        <TextField label={d.password} value={password} readOnly />
      </FormDialog>
    )
  }
  return (
    <FormDialog title={user.name} description={user.email} onSubmit={save} onClosed={onClosed}>
      <SwitchField name="active" label={d.active} hint={d.activeHint} defaultChecked />
      <SwitchField name="admin" label={d.admin} hint={adminHint} defaultChecked={user.role === "admin"} />
      <TextField
        label={d.password}
        hint={d.passwordHint}
        value={password}
        onChange={e => setPassword(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        minLength={10}
        maxLength={200}
        labelAction={<Button type="button" variant="link" className="-my-3 h-11 px-0" onClick={() => setPassword(randomPassword())}>{d.generate}</Button>}
      />
    </FormDialog>
  )
}
