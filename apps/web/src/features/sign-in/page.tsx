import { useState, type FormEvent } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { AnimatePresence, m } from "motion/react"
import { Eye, EyeOff } from "lucide-react"
import { ContentCard } from "@/components/domain/content-card"
import { BackgroundLines } from "@/components/layout/background-lines"
import { NAV } from "@/components/layout/navigation"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { iconSwap } from "@/lib/motion"
import { safeReturnPath, signIn } from "@/lib/session"
import copy from "./copy.json"

/**
 * Ingreso, fuera del shell. Maqueta: acepta cualquier contraseña; el navegador frena los campos
 * vacíos y el correo mal escrito (required, type=email). Vuelve a donde se iba (?volver=).
 */
export default function Page() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [status, setStatus] = useState(() =>
    params.has("salio") ? copy.signedOut : params.has("volver") ? copy.returnTo : "",
  )

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    signIn(remember)
    navigate(safeReturnPath(params.get("volver")), { replace: true })
  }

  return (
    <>
      <BackgroundLines />
      <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-10">
        <h1 className="sr-only">{`${copy.title} · ${NAV.appName}`}</h1>
        <div className="flex items-center gap-2.5">
          <b className="grid size-9 place-items-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground">{NAV.brand.initials}</b>
          <span className="leading-tight">
            <span className="block text-sm font-semibold">{NAV.brand.name}</span>
            <small className="block text-xs text-muted-foreground">{NAV.brand.subtitle}</small>
          </span>
        </div>

        <ContentCard title={copy.title} description={copy.description} footerNote={copy.demoNote} bodyClassName="max-h-none" className="w-full max-w-sm">
          <form onSubmit={submit} className="pt-2">
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="email">{copy.email}</FieldLabel>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  defaultValue={copy.demoEmail}
                  className="h-10"
                />
              </Field>

              <Field>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="password">{copy.password}</FieldLabel>
                  <Button type="button" variant="link" size="sm" className="h-auto px-0 text-xs" onClick={() => setStatus(copy.forgotMessage)}>
                    {copy.forgot}
                  </Button>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    autoFocus
                    className="h-10 pr-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute top-1/2 right-1 -translate-y-1/2"
                    aria-label={showPassword ? copy.hidePassword : copy.showPassword}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword(v => !v)}
                  >
                    <AnimatePresence mode="popLayout" initial={false}>
                      <m.span key={showPassword ? "hide" : "show"} className="grid place-items-center" {...iconSwap}>
                        {showPassword ? <EyeOff /> : <Eye />}
                      </m.span>
                    </AnimatePresence>
                  </Button>
                </div>
              </Field>

              <Field orientation="horizontal">
                <Checkbox id="remember" checked={remember} onCheckedChange={v => setRemember(v === true)} />
                <FieldLabel htmlFor="remember" className="font-normal">{copy.remember}</FieldLabel>
              </Field>

              <Button type="submit" variant="primary" className="h-10 w-full">{copy.submit}</Button>

              {/* Mensajes (salida, "la olvidaste"): los lee el lector de pantalla sin mover el foco */}
              <p role="status" className="min-h-5 text-center text-[0.8125rem] text-muted-foreground text-pretty">{status}</p>
            </FieldGroup>
          </form>
        </ContentCard>
      </main>
    </>
  )
}
