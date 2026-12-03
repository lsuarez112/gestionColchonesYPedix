import { type FormEvent, useState } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { CircleAlert, UserCheck } from "lucide-react"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { TextField } from "@/components/domain/text-field"
import { BackgroundLines } from "@/components/layout/background-lines"
import { NAV } from "@/components/layout/navigation"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { register, safeReturnPath, signIn } from "@/lib/session"
import copy from "./copy.json"

type Mode = "signIn" | "register"

/** Ingreso y registro, fuera del shell. Al ingresar vuelve a donde se iba (?volver=). */
export default function Page() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<Mode>("signIn")
  const [email, setEmail] = useState("")
  const [registered, setRegistered] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(() => (params.has("salio") ? copy.signedOut : params.has("volver") ? copy.returnTo : ""))
  const [error, setError] = useState("")
  const t = copy[mode]

  const switchMode = (next: Mode) => {
    setMode(next)
    setNotice("")
    setError("")
    setRegistered(false)
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const password = String(data.get("password"))
    setSaving(true)
    setNotice("")
    setError("")
    try {
      if (mode === "signIn") {
        await signIn(email, password)
        await navigate(safeReturnPath(params.get("volver")), { replace: true })
      } else {
        await register({ name: String(data.get("name")), email, password })
        setRegistered(true)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <BackgroundLines />
      {/* En el teléfono arranca arriba: el teclado no tapa el botón. */}
      <main className="flex min-h-dvh flex-col items-center gap-6 px-4 py-8 md:justify-center">
        <h1 className="sr-only">{`${t.title} · ${NAV.appName}`}</h1>
        <div className="flex items-center gap-2.5">
          <b className="grid size-9 place-items-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground">{NAV.brand.initials}</b>
          <span className="leading-tight">
            <span className="block text-sm font-semibold">{NAV.brand.name}</span>
            <small className="block text-xs text-muted-foreground">{NAV.brand.subtitle}</small>
          </span>
        </div>

        {registered ? (
          <ContentCard title={t.title} bodyClassName="max-h-none" className="w-full max-w-sm">
            <div role="alert">
              <EmptyState
                size="sm"
                icon={UserCheck}
                title={copy.registered.title}
                description={copy.registered.description.replace("{email}", () => email)}
              />
            </div>
            <Button variant="primary" className="h-11 w-full" onClick={() => switchMode("signIn")}>{copy.registered.back}</Button>
          </ContentCard>
        ) : (
          <ContentCard title={t.title} description={t.description} bodyClassName="max-h-none" className="w-full max-w-sm">
            {/* Un formulario por modo: así el gestor de contraseñas distingue ingresar de crear. */}
            <form key={mode} onSubmit={submit} className="pt-2">
              <FieldGroup className="gap-4">
                {mode === "register" && (
                  <TextField id="name" name="name" label={copy.register.name} autoComplete="name" autoCapitalize="words" enterKeyHint="next" maxLength={120} required />
                )}
                <TextField
                  id="email"
                  name="email"
                  type="email"
                  label={copy.email}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  autoComplete="username"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                />
                {mode === "signIn" ? (
                  <TextField
                    id="current-password"
                    name="password"
                    type="password"
                    label={copy.password}
                    autoComplete="current-password"
                    enterKeyHint="go"
                    required
                    labelAction={
                      <Button type="button" variant="link" className="-my-3 h-11 px-0 text-[0.8125rem]" onClick={() => setNotice(copy.signIn.forgotMessage)}>
                        {copy.signIn.forgot}
                      </Button>
                    }
                  />
                ) : (
                  <TextField
                    id="new-password"
                    name="password"
                    type="password"
                    label={copy.password}
                    hint={copy.register.passwordHint}
                    autoComplete="new-password"
                    enterKeyHint="go"
                    minLength={10}
                    maxLength={200}
                    required
                  />
                )}

                <div className="flex flex-col gap-1">
                  <div role="status" className="text-sm text-pretty *:mb-3">
                    {error && (
                      <p className="flex gap-2 rounded-lg bg-delete-soft p-3 text-delete-ink">
                        <CircleAlert className="mt-0.5 size-4 shrink-0" />
                        {error}
                      </p>
                    )}
                    {notice && <p className="text-muted-foreground">{notice}</p>}
                  </div>
                  <Button type="submit" variant="primary" className="h-11 w-full" disabled={saving}>{saving ? t.submitting : t.submit}</Button>
                  <Button type="button" variant="link" className="h-11 w-full" disabled={saving} onClick={() => switchMode(mode === "signIn" ? "register" : "signIn")}>
                    {t.switch}
                  </Button>
                </div>
              </FieldGroup>
            </form>
          </ContentCard>
        )}
      </main>
    </>
  )
}
