import { useState } from "react"
import { getSellers, type Level, type Module, mutate, type Permissions, type User, useData } from "@/api"
import { Choice, FormField } from "@/components/domain/form-fields"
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
      sellerId: readSeller(data),
      // Solo está a la vista con un vendedor elegido.
      seesUnassigned: data.has("sees-unassigned-shown") ? data.has("seesUnassigned") : undefined,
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
          content: loading ? <PermissionsSkeleton /> : <PermissionsFields user={user} admin={admin} />,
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

const ALL_SELLERS = "all"
/** Lo que muestra ventas o clientes: ahí importa de qué vendedor. */
const SALES_MODULES: Module[] = ["orders", "fulfillment", "cancel", "payments", "reports"]

/** El vendedor elegido, null si son todos, o undefined si no se cambia. Sin elegir no se guarda: vería lo de todos sin querer. */
function readSeller(data: FormData): string | null | undefined {
  if (data.has("admin") || !data.has("sellerId")) return undefined
  const value = data.get("sellerId") as string
  if (!value && SALES_MODULES.some(m => data.get(fieldName(m)) !== "none")) throw new Error(p.sellerMissing)
  return value && value !== ALL_SELLERS ? value : null
}

/** Puntos de partida para no elegir módulo por módulo. */
const PRESETS: { id: keyof typeof p.presets; permissions: Permissions }[] = [
  { id: "seller", permissions: { orders: "view", reports: "view" } },
  { id: "stock", permissions: { orders: "view", fulfillment: "edit", stock: "edit", documents: "edit" } },
  { id: "office", permissions: { orders: "edit", fulfillment: "edit", cancel: "edit", payments: "edit", stock: "view", prices: "view", documents: "view", sellers: "view", reports: "view" } },
]

const ROW = "flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:gap-4"

function PermissionsFields({ user, admin }: { user: User; admin: boolean }) {
  const sellers = useData(getSellers)
  // Elegir un punto de partida vuelve a montar los renglones con esos niveles.
  const [start, setStart] = useState({ permissions: user.permissions, key: 0 })
  const [seller, setSeller] = useState(user.sellerId ?? (SALES_MODULES.some(m => levelOf(user.permissions, m) !== "none") ? ALL_SELLERS : ""))
  return (
    <>
      <div className="flex flex-col gap-4" hidden={admin}>
        <div role="group" aria-label={p.presetsLabel} className="flex flex-wrap items-center gap-2">
          <span className="text-[0.8125rem] text-muted-foreground">{p.presetsLabel}</span>
          {PRESETS.map(({ id, permissions }) => (
            <Button key={id} type="button" variant="outline" className="h-11 sm:h-8" onClick={() => setStart(s => ({ permissions, key: s.key + 1 }))}>{p.presets[id]}</Button>
          ))}
        </div>
        <FormField id="user-seller" label={p.seller} hint={p.sellerHint}>
          <input type="hidden" name="sellerId" value={seller} />
          <Choice
            id="user-seller"
            className="h-11 w-full sm:h-9"
            value={seller}
            onChange={setSeller}
            placeholder={p.sellerPlaceholder}
            options={[{ value: ALL_SELLERS, label: p.allSellers }, ...sellers.map(s => ({ value: s.id, label: s.name }))]}
          />
        </FormField>
        {seller && seller !== ALL_SELLERS && (
          <>
            <input type="hidden" name="sees-unassigned-shown" value="1" />
            <SwitchField name="seesUnassigned" label={p.unassigned} hint={p.unassignedHint} defaultChecked={user.seesUnassigned} />
          </>
        )}
      </div>
      {admin && <p className="text-[0.8125rem] text-muted-foreground">{p.adminNote}</p>}
      {/* Escondidos y no desmontados: si se apaga Administrador, sigue lo que se había elegido. */}
      <ul className="-my-2.5 divide-y" hidden={admin}>
        {MODULES.map(module => <PermissionRow key={`${module}-${start.key}`} module={module} initial={levelOf(start.permissions, module)} />)}
      </ul>
    </>
  )
}

/** Un módulo con su nivel: Nada, Ver o Editar (Reportes solo se mira). Cambiarlo redibuja solo este renglón. Sin `initial` (cargando), no se puede elegir. */
function PermissionRow({ module, initial }: { module: Module; initial?: Level }) {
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
      {level && <input type="hidden" name={name} value={level} />}
      <ToggleGroup
        variant="outline"
        spacing={0}
        aria-labelledby={name}
        value={level ? [level] : []}
        disabled={!initial}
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
    <>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[0.8125rem] text-muted-foreground">{p.presetsLabel}</span>
          {/* Los textos no dependen de la respuesta: con ellos puestos, los renglones cortan en el mismo lugar. */}
          {PRESETS.map(({ id }) => <Button key={id} type="button" variant="outline" disabled className="h-11 sm:h-8">{p.presets[id]}</Button>)}
        </div>
        <FormField id="user-seller" label={p.seller} hint={p.sellerHint}>
          <Skeleton className="h-8 w-full" />
        </FormField>
      </div>
      <ul className="-my-2.5 divide-y">
        {MODULES.map(module => <PermissionRow key={module} module={module} />)}
      </ul>
    </>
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
