// Cuentas y textos de los links de pago.
import type { InterestFree, PaymentLink } from "@/api"
import { fill, formatPercent, formatShortDate } from "@/lib/format"
import copy from "./copy.json"

export const MAX_INSTALLMENTS = 36
export const INSTALLMENTS = [1, 2, 3, 6, 9, 12, 18, 24]

/** "1.234,50" → 1234.5. Vacío o sin sentido, NaN. */
export const parseAmount = (text: string) => (text.trim() ? Number(text.replace(/[$.\s]/g, "").replace(",", ".")) : NaN)
/** Un porcentaje no lleva miles: "12.5" y "12,5" son lo mismo. */
export const parsePercent = (text: string) => Number(text.replace(/[%\s]/g, "").replace(",", "."))
export const toText = (n: number) => String(n).replace(".", ",")

/** La misma cuenta que hace la API (modules/payments/links.ts), para mostrarla antes de generar. */
export const withSurcharge = (amount: number, percent: number) => Math.round(amount * (100 + percent)) / 100

const MONEY = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" })
/** Con centavos, si tiene: es exactamente lo que se cobra. */
export const formatExact = (n: number) => `$ ${MONEY.format(n)}`

/** El link que el cliente todavía puede pagar: uno de prueba no va en sus mensajes. */
export const isPayable = (link: PaymentLink) => link.status === "active" && !link.test

const counted = (texts: string[], count: number) => fill(texts[count === 1 ? 0 : 1], { count })
export const installmentsLabel = (count: number) => counted(copy.form.installmentsOption, count)

export const interestFreeOptions = (count: number) =>
  (Object.entries(copy.form.interestFreeOptions) as [InterestFree, string][]).map(([value, label]) => ({ value, label: fill(label, { count }) }))

export const termsText = ({ installments, surchargePercent, interestFree }: { installments: number; surchargePercent: number; interestFree: InterestFree }) =>
  (interestFree === "none" || installments === 1 ? counted(copy.terms, installments) : fill(copy.interestFree[interestFree], { count: installments })) + (surchargePercent > 0 ? ` · ${fill(copy.surcharge, { percent: formatPercent(surchargePercent) })}` : "")

const DATE = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit" })

export function linkDetail(link: PaymentLink) {
  if (link.paidAt) return fill(counted(copy.paidWith, link.paidInstallments ?? 1), { date: formatShortDate(link.paidAt).toLowerCase() })
  return termsText(link) + (link.status === "active" && link.expiresAt ? ` · ${fill(copy.expires, { date: DATE.format(link.expiresAt) })}` : "")
}

export const shareText = (link: PaymentLink) => fill(copy.message, { title: link.title, total: formatExact(link.total), url: link.url })
