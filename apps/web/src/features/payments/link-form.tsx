// Generar un link de pago, suelto o de un pedido, y compartirlo. Va dentro de un diálogo: cuerpo y pie.
import { type FormEvent, Fragment, useRef, useState } from "react"
import { CircleCheck, Link2 } from "lucide-react"
import { getPaymentModes, getPaymentPlans, type InterestFree, mutate, newRequestId, type Order, type PaymentLink, useData } from "@/api"
import { Choice, FormField } from "@/components/domain/form-fields"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { PanelBody, PanelFooter } from "@/features/stock/panel-dialog"
import { fill } from "@/lib/format"
import { isAdmin } from "@/lib/session"
import copy from "./copy.json"
import { ShareButtons } from "./link-list"
import { formatExact, INSTALLMENTS, installmentsLabel, interestFreeOptions, parseAmount, parsePercent, termsText, toText, withSurcharge } from "./payments"

const t = copy.form
const CUSTOM = "custom"
/** Mercado Pago pide un correo de este dominio en las pruebas. */
const TEST_EMAIL = "comprador@testuser.com"
const FIELD = "h-11 md:h-9"
const SELECT = "w-full min-w-0 data-[size=default]:h-11 md:data-[size=default]:h-9"

export function LinkForm({ order, due, replaces, onBack }: {
  order?: Order
  /** Lo que falta cobrar del pedido: se propone como monto. */
  due?: number
  /** El link activo del pedido: el nuevo lo reemplaza y lo anula, así el cliente no paga dos veces. Arranca con sus cuotas. */
  replaces?: PaymentLink
  onBack: () => void
}) {
  const plans = useData(getPaymentPlans)
  const modes = useData(getPaymentModes)
  const canTest = isAdmin() && modes.test
  const [test, setTest] = useState(replaces ? replaces.test : canTest && !modes.live)
  // El mismo al reintentar con los mismos datos: un corte de señal no genera dos links. Con otros datos, es otro link.
  const attempt = useRef({ data: "", requestId: "" })
  const samePlan = replaces && plans.find(p => p.installments === replaces.installments && p.surchargePercent === replaces.surchargePercent && p.interestFree === replaces.interestFree)
  const [planId, setPlanId] = useState(replaces ? (samePlan ? String(samePlan.id) : CUSTOM) : plans[0] ? String(plans[0].id) : CUSTOM)
  const [title, setTitle] = useState(order ? fill(t.orderConcept, order) : "")
  const [email, setEmail] = useState(order?.customerEmail ?? "")
  const [amount, setAmount] = useState(due ? toText(due) : "")
  const start = replaces ?? plans[0]
  const [installments, setInstallments] = useState(start?.installments ?? 1)
  const [surcharge, setSurcharge] = useState(toText(start?.surchargePercent ?? 0))
  const [interestFree, setInterestFree] = useState<InterestFree>(start?.interestFree ?? "none")
  const [expires, setExpires] = useState("7")
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [created, setCreated] = useState<PaymentLink | null>(null)

  const base = Math.round(parseAmount(amount) * 100) / 100
  const percent = Math.round(parsePercent(surcharge) * 100) / 100
  const amountOk = base >= 1
  const percentOk = percent >= 0 && percent <= 200
  const total = amountOk && percentOk ? withSurcharge(base, percent) : null

  const choosePlan = (id: string) => {
    setPlanId(id)
    const plan = plans.find(p => String(p.id) === id)
    if (!plan) return
    setInstallments(plan.installments)
    setSurcharge(toText(plan.surchargePercent))
    setInterestFree(plan.interestFree)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (total === null || saving) return
    setSaving(true)
    setError("")
    const body = { orderId: order?.id, title, amount: base, installments, surchargePercent: percent, interestFree, expiresInDays: Number(expires), payerEmail: test ? TEST_EMAIL : email.trim(), test, replaces: replaces?.id }
    const data = JSON.stringify(body)
    if (attempt.current.data !== data) attempt.current = { data, requestId: newRequestId() }
    try {
      setCreated(await mutate<PaymentLink>("POST", "/payments/links", { requestId: attempt.current.requestId, ...body }))
    } catch (e) {
      setError((e as Error).message)
    }
    setSaving(false)
  }

  if (created) {
    return (
      <>
        <PanelBody>
          <div role="status" className="flex flex-col items-center gap-1 py-2 text-center">
            <CircleCheck className="mb-1 size-8 text-accept-ink" aria-hidden="true" />
            <p className="text-base font-semibold">{created.test ? copy.created.testTitle : copy.created.title}</p>
            <p className="text-muted-foreground text-pretty">{created.test ? copy.created.testDescription : copy.created.description}</p>
            <p className="mt-3 text-2xl font-semibold tabular-nums">{formatExact(created.total)}</p>
            <p className="text-[0.8125rem] text-muted-foreground wrap-anywhere">{created.title} · {termsText(created)}</p>
          </div>
          {created.test && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-muted/60 p-3 text-[0.8125rem]">
              {copy.created.testCard.map(([name, value]) => (
                <Fragment key={name}><dt className="text-muted-foreground">{name}</dt><dd className="text-right font-medium tabular-nums select-all">{value}</dd></Fragment>
              ))}
            </dl>
          )}
          <Input readOnly value={created.url} aria-label={copy.created.title} className={FIELD} onFocus={e => e.target.select()} />
          <div className="flex flex-wrap gap-2 *:h-11 *:grow md:*:h-9"><ShareButtons link={created} phone={order?.customerPhone} /></div>
        </PanelBody>
        <PanelFooter><Button variant="primary" onClick={onBack}>{copy.created.done}</Button></PanelFooter>
      </>
    )
  }

  // La cantidad de un plan que no está entre las comunes también se ofrece.
  const counts = [...new Set([...INSTALLMENTS, installments])].sort((a, b) => a - b)
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <PanelBody>
        {canTest && (
          <div className="flex items-center justify-between gap-4 rounded-lg bg-muted/60 p-3">
            <div>
              <Label htmlFor="l-test" className="text-[0.8125rem]">{t.test}</Label>
              <p id="l-test-help" className="mt-1 text-xs text-muted-foreground">{t.testHint}</p>
            </div>
            <Switch id="l-test" aria-describedby="l-test-help" checked={test} disabled={!modes.live} onCheckedChange={setTest} />
          </div>
        )}
        {replaces && (
          <p role="note" className="rounded-lg bg-warning-soft px-3 py-2.5 text-[0.8125rem] text-warning-ink text-pretty">
            {fill(t.replaces, { amount: formatExact(replaces.total) })}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="l-title" label={t.concept} hint={t.conceptHint} className="sm:col-span-2">
            <Input id="l-title" required maxLength={120} autoComplete="off" aria-describedby="l-title-help" className={FIELD} value={title} onChange={e => setTitle(e.target.value)} />
          </FormField>
          {!test && <FormField id="l-email" label={t.email} hint={t.emailHint} className="sm:col-span-2">
            <Input id="l-email" type="email" required maxLength={128} autoComplete="off" aria-describedby="l-email-help" className={FIELD} value={email} onChange={e => setEmail(e.target.value)} />
          </FormField>}
          <FormField id="l-amount" label={t.amount} error={tried && !amountOk ? t.amountError : undefined}>
            <Input id="l-amount" inputMode="decimal" autoComplete="off" className={FIELD} value={amount} aria-invalid={(tried && !amountOk) || undefined} aria-describedby="l-amount-help" onChange={e => setAmount(e.target.value)} />
          </FormField>
          <FormField id="l-expires" label={t.expires}>
            <Choice id="l-expires" className={SELECT} value={expires} onChange={setExpires} options={Object.entries(t.expiresOptions).map(([value, label]) => ({ value, label }))} />
          </FormField>
          {plans.length > 0 && (
            <fieldset className="min-w-0 sm:col-span-2">
              <legend className="mb-1.5 text-[0.8125rem] leading-none font-medium">{t.plan}</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[...plans.map(p => ({ id: String(p.id), name: p.name, detail: termsText(p) })), { id: CUSTOM, name: t.custom, detail: t.customDetail }].map(p => (
                  <label key={p.id} className="flex min-h-14 cursor-pointer flex-col justify-center rounded-lg border px-3 py-2 hover:bg-muted/60 has-checked:border-accept-ink/60 has-checked:bg-accept-soft has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
                    <input type="radio" name="plan" className="sr-only" value={p.id} checked={planId === p.id} onChange={() => choosePlan(p.id)} />
                    <span className="text-sm font-medium wrap-anywhere">{p.name}</span>
                    <span className="text-xs text-muted-foreground">{p.detail}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {planId === CUSTOM && (
            <>
              <FormField id="l-installments" label={t.installments} hint={t.installmentsHint}>
                <Choice id="l-installments" className={SELECT} value={String(installments)} onChange={v => setInstallments(Number(v))} options={counts.map(n => ({ value: String(n), label: installmentsLabel(n) }))} />
              </FormField>
              <FormField id="l-surcharge" label={t.surcharge} error={percentOk ? undefined : t.surchargeError}>
                <Input id="l-surcharge" inputMode="decimal" autoComplete="off" className={FIELD} value={surcharge} aria-invalid={!percentOk || undefined} aria-describedby="l-surcharge-help" onChange={e => setSurcharge(e.target.value)} />
              </FormField>
              {installments > 1 && (
                <FormField id="l-free" label={t.interestFree}>
                  <Choice id="l-free" className={SELECT} value={interestFree} onChange={setInterestFree} options={interestFreeOptions(installments)} />
                </FormField>
              )}
            </>
          )}
        </div>
        <div className="flex flex-col gap-1.5 rounded-lg border border-accept-ink/30 bg-accept-soft p-4" aria-live="polite">
          <p className="flex items-baseline justify-between gap-3">
            <span className="font-semibold text-accept-ink">{t.total}</span>
            <b className="text-2xl font-semibold text-accept-ink tabular-nums">{total === null ? "—" : formatExact(total)}</b>
          </p>
          {total !== null && percent > 0 && <p className="text-[0.8125rem] text-foreground/80 tabular-nums">{fill(t.breakdown, { amount: formatExact(base), surcharge: formatExact(total - base) })}</p>}
          {installments > 1 && <p className="text-[0.8125rem] text-foreground/80 text-pretty">{fill(t.interest[interestFree], { count: installments })}</p>}
        </div>
      </PanelBody>
      <PanelFooter error={error}>
        <Button type="button" variant="neutral" disabled={saving} onClick={onBack}>{t.back}</Button>
        <Button type="submit" variant="primary" disabled={saving}><Link2 />{saving ? t.creating : t.create}</Button>
      </PanelFooter>
    </form>
  )
}
