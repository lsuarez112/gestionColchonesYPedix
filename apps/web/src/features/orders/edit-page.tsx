import { useState } from "react"
import { Link, Navigate, useNavigate, useParams } from "react-router"
import { ArrowLeft, SearchX } from "lucide-react"
import { getOrders, useData } from "@/api"
import type { Order } from "@/api/types"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { Button } from "@/components/ui/button"
import { can } from "@/lib/permissions"
import copy from "./copy.json"
import { OrderForm } from "./order-form"
import { listMemory, orderLink } from "./order-utils"

const t = copy.form

/** Edición de un pedido: /pedidos/:orderId/editar. Al terminar se vuelve a donde se estaba. */
export default function Page() {
  const orders = useData(getOrders)
  const { orderId } = useParams()
  const navigate = useNavigate()
  const order = orders.find(o => o.id === Number(orderId))
  // Solo al entrar: si otro lo cancela mientras tanto, lo escrito no desaparece y lo avisa el servidor al guardar.
  const [editable] = useState(can("orders", "edit") && order?.status !== "cancelled")

  if (!order) {
    return (
      <>
        <PageHeader title={t.editTitle} />
        <div className="rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
          <EmptyState icon={SearchX} title={t.notFound.title} description={t.notFound.description} action={{ label: t.notFound.action, to: "/pedidos" }} />
        </div>
      </>
    )
  }
  const detail = orderLink(order.number)
  if (!editable) return <Navigate to={detail} replace />

  // React Router numera las entradas: en la primera (un enlace abierto en otra pestaña) no hay a dónde volver.
  const leave = () => void (window.history.state?.idx > 0 ? navigate(-1) : navigate(detail, { replace: true }))
  const saved = (next: Order) => {
    listMemory.saved = { order: next, readWith: orders }
    leave()
  }

  return (
    <>
      <Button
        variant="link"
        className="mb-1 h-11 px-0"
        nativeButton={false}
        render={<Link to={detail} onClick={e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); leave() } }} />}
      >
        <ArrowLeft />{t.back}
      </Button>
      <PageHeader title={<>{t.editTitle} <span className="font-mono text-lg font-medium">{order.number}</span></>} description={t.editDescription} className="mb-4" />
      <OrderForm key={order.id} order={order} onSaved={saved} onBack={leave} />
    </>
  )
}
