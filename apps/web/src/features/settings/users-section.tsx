import { useState, type FormEvent } from "react"
import { CircleAlert, Search, SearchX, Trash2, UserPlus, Users } from "lucide-react"
import type { Role } from "@/api/types"
import { CURRENT_USER_ID } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { initials, timeAgo } from "@/lib/format"
import { ConfirmDialog } from "./confirm-dialog"
import copy from "./copy.json"
import { SelectField } from "./setting-controls"
import { fill, type Config, type LocalUser } from "./use-config"

const t = copy.users

export function UserAvatar({ name }: { name: string }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground" aria-hidden="true">
      {initials(name)}
    </span>
  )
}

export function UsersSection({ config }: { config: Config }) {
  const { account, users, setUserRole, inviteUser, removeUser } = config
  const [query, setQuery] = useState("")
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<LocalUser | null>(null)

  const roleOptions = account.roles.map(r => ({ value: r.id, label: r.name }))
  const roleName = (id: Role) => account.roles.find(r => r.id === id)?.name ?? id
  const q = query.trim().toLowerCase()
  const shown = q ? users.filter(u => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)) : users
  const onlyYou = users.every(u => u.id === CURRENT_USER_ID)

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <ContentCard
        title={t.title}
        description={t.description}
        bodyClassName="max-h-none"
        headerAction={
          <Button variant="primary" size="sm" onClick={() => setInviting(true)}>
            <UserPlus data-icon="inline-start" />
            {t.invite}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          {!onlyYou && (
            <div className="relative sm:max-w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t.searchPlaceholder} aria-label={t.search} className="pl-8" />
            </div>
          )}

          {shown.length ? (
            <ul className="flex flex-col divide-y">
              {shown.map(user => {
                const isYou = user.id === CURRENT_USER_ID
                return (
                  <li key={user.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-1">
                    <UserAvatar name={user.name} />
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        <span className="truncate">{user.name}</span>
                        {isYou && <Badge variant="neutral">{t.you}</Badge>}
                        {user.invited && <Badge variant="info">{t.invited}</Badge>}
                      </p>
                      <p className="truncate text-[0.8125rem] text-muted-foreground">
                        {user.email} · {user.invited ? t.invitedSince : user.lastSeenMinutes < 1 ? t.activeNow : fill(t.active, { when: timeAgo(user.lastSeenMinutes) })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <SelectField
                        label={fill(t.roleLabel, { name: user.name })}
                        value={user.role}
                        options={roleOptions}
                        disabled={isYou}
                        className="w-40"
                        onChange={v => setUserRole(user, v as Role, roleName)}
                      />
                      {!isYou && (
                        <Button variant="delete-soft" size="icon-sm" aria-label={fill(t.removeLabel, { name: user.name })} onClick={() => setRemoving(user)}>
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <EmptyState
              size="sm"
              icon={SearchX}
              title={t.emptySearch.title}
              description={t.emptySearch.description}
              action={{ label: t.emptySearch.clear, onClick: () => setQuery("") }}
            />
          )}

          {onlyYou && (
            <div className="rounded-lg border border-dashed">
              <EmptyState
                size="sm"
                icon={Users}
                title={t.emptyOthers.title}
                description={t.emptyOthers.description}
                action={{ label: t.invite, icon: UserPlus, onClick: () => setInviting(true) }}
              />
            </div>
          )}
        </div>
      </ContentCard>

      <ContentCard title={t.roles.title} description={t.roles.description} bodyClassName="max-h-none">
        <dl className="flex flex-col gap-3">
          {account.roles.map(r => (
            <div key={r.id}>
              <dt className="text-sm font-medium">{r.name}</dt>
              <dd className="text-[0.8125rem] text-muted-foreground">{r.description}</dd>
            </div>
          ))}
        </dl>
      </ContentCard>

      <InviteDialog
        open={inviting}
        users={users}
        roles={roleOptions}
        onClose={() => setInviting(false)}
        onInvite={(user, role) => inviteUser(user, roleName(role))}
      />
      <ConfirmDialog
        content={removing && { title: fill(copy.removeUserDialog.title, { name: removing.name }), description: copy.removeUserDialog.description, confirm: copy.removeUserDialog.confirm }}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && removeUser(removing)}
      />
    </div>
  )
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function InviteDialog({ open, users, roles, onClose, onInvite }: {
  open: boolean
  users: LocalUser[]
  roles: { value: string; label: string }[]
  onClose: () => void
  onInvite: (user: LocalUser, role: Role) => void
}) {
  return (
    <Dialog open={open} onOpenChange={o => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        {open && <InviteForm users={users} roles={roles} onClose={onClose} onInvite={onInvite} />}
      </DialogContent>
    </Dialog>
  )
}

function InviteForm({ users, roles, onClose, onInvite }: { users: LocalUser[]; roles: { value: string; label: string }[]; onClose: () => void; onInvite: (user: LocalUser, role: Role) => void }) {
  const d = copy.inviteDialog
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<Role>("operations")
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const address = email.trim().toLowerCase()
    if (!e.currentTarget.checkValidity() || !address) return setError(d.invalid)
    if (users.some(u => u.email.toLowerCase() === address)) return setError(d.duplicate)
    const local = address.split("@")[0]
    onInvite({ id: address, name: local.split(/[._-]/).filter(Boolean).map(capitalize).join(" "), email: address, role, lastSeenMinutes: 0, invited: true }, role)
    onClose()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{d.title}</DialogTitle>
        <DialogDescription>{d.description}</DialogDescription>
      </DialogHeader>
      <Field data-invalid={!!error}>
        <FieldLabel htmlFor="invite-email">{d.email}</FieldLabel>
        <Input id="invite-email" type="email" autoComplete="off" value={email} aria-invalid={!!error} placeholder={d.emailPlaceholder} onChange={e => { setEmail(e.target.value); setError(null) }} />
        {error && <p role="alert" className="flex items-center gap-1.5 text-[0.8125rem] text-delete-ink"><CircleAlert className="size-4 shrink-0" />{error}</p>}
      </Field>
      <Field>
        <FieldLabel htmlFor="invite-role">{d.role}</FieldLabel>
        <SelectField id="invite-role" label={d.role} value={role} options={roles} onChange={v => setRole(v as Role)} className="w-full" />
      </Field>
      <DialogFooter>
        <DialogClose render={<Button variant="neutral" type="button" />}>{d.cancel}</DialogClose>
        <Button variant="accept" type="submit">{d.submit}</Button>
      </DialogFooter>
    </form>
  )
}
