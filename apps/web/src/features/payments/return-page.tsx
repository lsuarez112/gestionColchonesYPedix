// A dónde vuelve el cliente después de pagar en Mercado Pago. Sin sesión.
import { useCallback, useEffect, useState } from "react"
import { useParams } from "react-router"
import { Ban, CircleAlert, CircleCheck, Hourglass, Loader, Undo2 } from "lucide-react"
import { ApiError, type PaymentReturn, request } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { BackgroundLines } from "@/components/layout/background-lines"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { fill } from "@/lib/format"
import copy from "./copy.json"
import { formatExact } from "./payments"

const t = copy.return
const ICON = { paid: CircleCheck, processing: Hourglass, active: CircleAlert, refunded: Undo2, cancelled: Ban, expired: Ban }
const TONE = { paid: "success", processing: "warning", active: "warning", refunded: "neutral", cancelled: "neutral", expired: "neutral" } as const
// El pago puede confirmarse unos segundos después de volver.
const RETRY_MS = 4000
const RETRIES = 8

export default function Page() {
  const { id } = useParams()
  const [payment, setPayment] = useState<PaymentReturn | null>(null)
  const [error, setError] = useState("")
  const [reads, setReads] = useState(0)

  const read = useCallback(async () => {
    try {
      setPayment(await request<PaymentReturn>("GET", `/payments/return/${id}`))
      setError("")
    } catch (e) {
      setError((e as ApiError).message)
    }
    setReads(n => n + 1)
  }, [id])

  const waiting = !payment || payment.status === "active" || payment.status === "processing"
  useEffect(() => {
    if (!waiting || reads > RETRIES) return
    const timer = setTimeout(() => void read(), reads ? RETRY_MS : 0)
    return () => clearTimeout(timer)
  }, [waiting, reads, read])

  return (
    <>
      <BackgroundLines />
      <main className="grid min-h-dvh place-items-center px-4 py-8">
        <ContentCard title={t.heading} bodyClassName="max-h-none" className="w-full max-w-sm">
          <div role="status">
            {payment ? (
              <EmptyState
                size="sm"
                tone={TONE[payment.status]}
                icon={ICON[payment.status]}
                title={t[payment.status].title}
                description={fill(t[payment.status].text, { total: formatExact(payment.total), title: payment.title })}
              />
            ) : (
              <EmptyState size="sm" icon={error ? CircleAlert : Loader} title={error ? t.error : t.loading} description={error} />
            )}
          </div>
          {payment?.test && <p className="flex justify-center"><Badge variant="info">{copy.test}</Badge></p>}
          {payment?.url && <Button variant="primary" className="h-11 w-full" nativeButton={false} render={<a href={payment.url} />}>{t.again}</Button>}
          {!payment && error && <Button variant="neutral" className="h-11 w-full" onClick={() => void read()}>{t.retry}</Button>}
        </ContentCard>
      </main>
    </>
  )
}
