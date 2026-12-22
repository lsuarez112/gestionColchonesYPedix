import { useState } from "react"
import { type Level, type Module, mutate, type Permissions, type User } from "@/api"
import { TextField } from "@/components/domain/text-field"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { fill } from "@/lib/format"
import { ACTION_ONLY, levelOf, MODULES, VIEW_ONLY } from "@/lib/permissions"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { FormDialog, SwitchField } from "./form-dialog"

const d = copy.users.dialog
const p = copy.permissions

export type UserTab = "user" | "permissions"

interface UserDialogProps {
  user: User
  adminHint: string
  defaultTab?: UserTab
  /** Todavía no respondió la API: se ven esqueletos y no se puede guardar. */
  loading?: boolean
  onClosed: () => void
}

export function UserDialog({ user, adminHint, defaultTab = "user", loading = false, onClosed }: UserDialogProps) {
  const [admin, setAdmin] = useState(user.role === "admin")
  /** La contraseña recién guardada, para copiarla. */
  const [savedPassword, setSavedPassword] = useState("")

  const save = async (data: FormData) => {
    const password = data.get("password") as string
    await mutate("PATCH", `/users/${user.id}`, {
      role: data.has("admin") ? "admin" : "operations",
      status: data.has("active") ? "active" : "disabled",
      permissions: readPermissions(data),
      password: password || undefined,
    })
    if (!password) toast.success(d.saved)
    setSavedPassword(password)
    return !!password // queda abierto para copiarla
  }

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(savedPassword)
    } catch {
      throw new Error(d.copyFailed)
    }
    toast.success(d.copied)
  }

  if (savedPassword) {
    return (
      <FormDialog title={fill(d.savedTitle, user)} description={d.savedDescription} submitLabel={d.copy} cancelLabel={d.close} onSubmit={copyPassword} onClosed={onClosed}>
        <TextField label={d.password} value={savedPassword} readOnly />
      </FormDialog>
    )
  }
  return (
    <FormDialog
      title={user.name}
      description={user.email}
      loading={loading}
      defaultTab={defaultTab}
      tabs={[
        {
          id: "user",
          title: d.userTab,
          content: loading ? (
            <UserSkeleton />
          ) : (
            <>
              <SwitchField name="active" label={d.active} hint={d.activeHint} defaultChecked />
              <SwitchField name="admin" label={d.admin} hint={adminHint} defaultChecked={user.role === "admin"} onCheckedChange={setAdmin} />
              <PasswordField />
            </>
          ),
        },
        {
          id: "permissions",
          title: p.title,
          lazy: true,
          content: loading ? <PermissionsSkeleton /> : <PermissionsFields permissions={user.permissions} admin={admin} />,
        },
      ]}
      onSubmit={save}
      onClosed={onClosed}
    />
  )
}

// Sin los que se confunden al dictarla (l, o, 0, 1). Son 32: el resto de un byte sale parejo.
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"
const randomPassword = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), n => ALPHABET[n % 32]).join("").replace(/(.{4})(?=.)/g, "$1-")

/** Guarda su propio valor: escribir no redibuja el resto del diálogo. */
function PasswordField() {
  const [password, setPassword] = useState("")
  return (
    <TextField
      name="password"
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
  )
}

const fieldName = (module: Module) => `permission-${module}`

/** Los niveles elegidos, o undefined (no se cambian) si no se llegó a abrir la pestaña de permisos. */
const readPermissions = (data: FormData): Permissions | undefined =>
  data.has(fieldName(MODULES[0])) ? Object.fromEntries(MODULES.map(m => [m, data.get(fieldName(m)) as Level])) : undefined

const ROW = "flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:gap-4"

function PermissionsFields({ permissions, admin }: { permissions: Permissions; admin: boolean }) {
  return (
    <>
      {admin && <p className="text-[0.8125rem] text-muted-foreground">{p.adminNote}</p>}
      {/* Escondidos y no desmontados: si se apaga Administrador, sigue lo que se había elegido. */}
      <ul className="-my-2.5 divide-y" hidden={admin}>
        {MODULES.map(module => <PermissionRow key={module} module={module} initial={levelOf(permissions, module)} />)}
      </ul>
    </>
  )
}

/** Un módulo con su nivel: Nada, Ver o Editar (Reportes solo se mira). Cambiarlo redibuja solo este renglón. */
function PermissionRow({ module, initial }: { module: Module; initial: Level }) {
  const [level, setLevel] = useState(initial)
  const action = ACTION_ONLY.includes(module)
  const levels: Level[] = action ? ["none", "edit"] : VIEW_ONLY.includes(module) ? ["none", "view"] : ["none", "view", "edit"]
  const { title, hint } = p.modules[module]
  const name = fieldName(module)
  return (
    <li className={ROW}>
      <span className="min-w-0 flex-1">
        <span id={name} className="block text-sm font-medium">{title}</span>
        <span className="block text-[0.8125rem] text-muted-foreground">{hint}</span>
      </span>
      <input type="hidden" name={name} value={level} />
      <ToggleGroup
        variant="outline"
        spacing={0}
        aria-labelledby={name}
        value={[level]}
        onValueChange={v => { if (v[0]) setLevel(v[0] as Level) }}
        className="w-full shrink-0 sm:w-fit"
      >
        {levels.map(l => (
          <ToggleGroupItem key={l} value={l} className="h-11 flex-1 px-3 sm:h-8">{action ? p.actionLevels[l as "none" | "edit"] : p.levels[l]}</ToggleGroupItem>
        ))}
      </ToggleGroup>
    </li>
  )
}

// Misma forma que los campos: al llegar la respuesta nada salta de lugar.
function UserSkeleton() {
  return (
    <>
      {[0, 1].map(i => (
        <div key={i} className="flex min-h-11 items-center gap-4">
          <TextSkeleton />
          <Skeleton className="h-[18px] w-8 rounded-full" />
        </div>
      ))}
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-9 w-full max-md:h-11" />
      </div>
    </>
  )
}

function PermissionsSkeleton() {
  return (
    <div className="-my-2.5 divide-y">
      {MODULES.map(module => (
        <div key={module} className={ROW}>
          <TextSkeleton />
          <Skeleton className="h-11 w-full shrink-0 sm:h-8 sm:w-40" />
        </div>
      ))}
    </div>
  )
}

function TextSkeleton() {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 py-1">
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-3 w-4/5" />
    </div>
  )
}
