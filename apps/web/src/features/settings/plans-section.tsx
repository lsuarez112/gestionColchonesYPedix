import { useState } from "react"
import { CreditCard } from "lucide-react"
import { getPaymentPlans, type InterestFree, mutate, type PaymentPlan, useData } from "@/api"
import { Choice, FormField } from "@/components/domain/form-fields"
import { EmptyState } from "@/components/domain/empty-state"
import { TextField } from "@/components/domain/text-field"
import paymentsCopy from "@/features/payments/copy.json"
import { interestFreeOptions, MAX_INSTALLMENTS, parsePercent, termsText, toText } from "@/features/payments/payments"
import { fill } from "@/lib/format"
import { isAdmin } from "@/lib/session"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { FormDialog } from "./form-dialog"
import { ItemRow, ListCard } from "./item-list"

const t = paymentsCopy.plans
const f = paymentsCopy.form

/** Cuotas y recargos que se ofrecen al generar un link de pago. */
export function PlansSection() {
  const plans = useData(getPaymentPlans)
  const admin = isAdmin()
  const [editing, setEditing] = useState<PaymentPlan | "new" | null>(null)

  return (
    <ListCard title={t.title} description={t.description} add={admin ? { label: t.add, onClick: () => setEditing("new") } : undefined}>
      {plans.length ? (
        <ul className="divide-y">
          {plans.map(plan => (
            <ItemRow
              key={plan.id}
              leading={
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <CreditCard className="size-4" />
                </span>
              }
              name={plan.name}
              detail={termsText(plan)}
              onEdit={admin ? () => setEditing(plan) : undefined}
            />
          ))}
        </ul>
      ) : (
        <EmptyState size="sm" icon={CreditCard} title={t.empty} description={admin ? t.emptyAdmin : t.emptyOther} />
      )}
      {editing && <PlanDialog plan={editing === "new" ? null : editing} onClosed={() => setEditing(null)} />}
    </ListCard>
  )
}

function PlanDialog({ plan, onClosed }: { plan: PaymentPlan | null; onClosed: () => void }) {
  const [installments, setInstallments] = useState(String(plan?.installments ?? 3))
  const [interestFree, setInterestFree] = useState<InterestFree>(plan?.interestFree ?? "none")
  const save = async (data: FormData) => {
    const surchargePercent = Math.round(parsePercent(String(data.get("surcharge"))) * 100) / 100
    if (!(surchargePercent >= 0 && surchargePercent <= 200)) throw new Error(`${f.surcharge}: ${f.surchargeError}`)
    const body = { name: data.get("name"), installments: Number(installments), surchargePercent, interestFree }
    if (plan) await mutate("PATCH", `/payments/plans/${plan.id}`, body)
    else await mutate("POST", "/payments/plans", body)
  }
  return (
    <FormDialog
      title={plan ? fill(copy.edit, plan) : t.add}
      onSubmit={save}
      onClosed={onClosed}
      remove={plan ? {
        label: t.remove,
        question: fill(t.removeQuestion, plan),
        text: t.removeText,
        onConfirm: async () => {
          await mutate("DELETE", `/payments/plans/${plan.id}`)
          toast.success(fill(copy.removed, plan))
        },
      } : undefined}
    >
      <TextField name="name" label={t.name} defaultValue={plan?.name} autoComplete="off" enterKeyHint="next" maxLength={120} required />
      <TextField name="installments" type="number" min={1} max={MAX_INSTALLMENTS} step={1} label={f.installments} hint={f.installmentsHint} value={installments} onChange={e => setInstallments(e.target.value)} required />
      {Number(installments) > 1 && (
        <FormField id="p-free" label={f.interestFree} hint={fill(f.interest[interestFree], { count: installments })}>
          <Choice id="p-free" className="w-full data-[size=default]:h-11 md:data-[size=default]:h-9" value={interestFree} onChange={setInterestFree} options={interestFreeOptions(Number(installments))} />
        </FormField>
      )}
      <TextField name="surcharge" inputMode="decimal" label={f.surcharge} defaultValue={toText(plan?.surchargePercent ?? 0)} autoComplete="off" enterKeyHint="done" required />
    </FormDialog>
  )
}
