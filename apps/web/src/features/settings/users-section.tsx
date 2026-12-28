import { memo, useCallback, useState } from "react"
import { type Account, CURRENT_USER_ID, getAccount, getSellers, mutate, type Seller, type User, type UserStatus, useData } from "@/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { fill, formatShortDate, initials } from "@/lib/format"
import { ACTION_ONLY, levelOf, MODULES } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { ItemRow, ListCard } from "./item-list"
import { UserDialog, type UserTab } from "./user-dialog"

const t = copy.users
const p = copy.permissions

/** "Pedidos: edita · Stock: ve", para la lista. */
const summary = (user: User, sellers: Seller[]) =>
  [...(user.sellerId ? [fill(p.onlySeller, { name: sellers.find(s => s.id === user.sellerId)?.name ?? user.sellerId })] : []), ...MODULES.flatMap(m => {
    const level = levelOf(user.permissions, m)
    if (level === "none") return []
    return [ACTION_ONLY.includes(m) ? p.modules[m].title : `${p.modules[m].title}: ${p.summary[level]}`]
  })].join(" · ") || p.noneShort

interface Editing {
  user: User
  tab?: UserTab
  loading?: boolean
}

/** Solo para administradores. */
export function UsersSection() {
  const { users, roles } = useData(getAccount)
  const sellers = useData(getSellers)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [saving, setSaving] = useState(false)
  const pending = users.filter(u => u.status === "pending")
  const disabled = users.filter(u => u.status === "disabled")
  const edit = useCallback((user: User) => setEditing({ user }), [])

  const setStatus = async (user: User, status: UserStatus, title: string, description?: string) => {
    // Recién aprobado no tiene ningún módulo: se elige enseguida qué puede usar. Se abre ya, con esqueletos.
    const approving = user.status === "pending" && status === "active"
    // Si mientras tanto se cerró, la respuesta no lo vuelve a abrir.
    const settle = (next: Editing | null) => setEditing(now => (now?.loading && now.user.id === user.id ? next : now))
    setSaving(true)
    if (approving) setEditing({ user, tab: "permissions", loading: true })
    try {
      const saved = await mutate<User>("PATCH", `/users/${user.id}`, { status })
      toast.success(fill(title, user), { description })
      if (approving) settle({ user: saved, tab: "permissions" })
    } catch (e) {
      if (approving) settle(null)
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

      <ActiveUsers users={users} sellers={sellers} roles={roles} onEdit={edit} />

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

      {editing && (
        <UserDialog
          user={editing.user}
          defaultTab={editing.tab}
          loading={editing.loading}
          adminHint={roles.find(r => r.id === "admin")?.description ?? ""}
          onClosed={() => setEditing(null)}
        />
      )}
    </div>
  )
}

/** Memorizada: abrir el diálogo o guardar no redibuja la lista, que es lo más largo de la pantalla. */
const ActiveUsers = memo(function ActiveUsers({ users, sellers, roles, onEdit }: { users: User[]; sellers: Seller[]; roles: Account["roles"]; onEdit: (user: User) => void }) {
  return (
    <ListCard title={t.activeTitle} description={t.activeDescription}>
      <ul className="divide-y">
        {users.filter(u => u.status === "active").map(user => {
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
                  {user.role === "admin" ? roles.find(r => r.id === user.role)?.name : summary(user, sellers)} · {user.lastSeenAt ? fill(t.lastSeen, { when: formatShortDate(user.lastSeenAt) }) : t.neverSeen}
                </>
              }
              onEdit={isMe ? undefined : () => onEdit(user)}
            />
          )
        })}
      </ul>
    </ListCard>
  )
})

function UserAvatar({ user }: { user: User }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground" aria-hidden="true">
      {initials(user.name)}
    </span>
  )
}
