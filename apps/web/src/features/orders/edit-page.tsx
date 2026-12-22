import { useState } from "react"
import { Link, Navigate, useNavigate, useParams } from "react-router"
import { ArrowLeft, ExternalLink, PenLine, SearchX, ShoppingBag } from "lucide-react"
import { getOrders, useData } from "@/api"
import type { Order } from "@/api/types"
import { EmptyState } from "@/components/domain/empty-state"
import { PageHeader } from "@/components/domain/page-header"
import { Button } from "@/components/ui/button"
import { fill } from "@/lib/format"
import { can } from "@/lib/permissions"
import copy from "./copy.json"
import { OrderForm } from "./order-form"
import { listMemory, newOrderLink, orderLink } from "./order-utils"

const t = copy.form

/** Alta de un pedido (/pedidos/nuevo) o su edición (/pedidos/:orderId/editar). Al terminar se vuelve a donde se estaba. */
export default function Page() {
  const orders = useData(getOrders)
  const { orderId } = useParams()
  const navigate = useNavigate()
  const order = orders.find(o => o.id === Number(orderId))
  // Solo al entrar: si otro lo cancela mientras tanto, lo escrito no desaparece y lo avisa el servidor al guardar.
  const [editable] = useState(can("orders", "edit") && order?.status !== "cancelled")

  if (!orderId) return <NewOrder orders={orders} />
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
      <PageHeader title={<>{t.editTitle} <span className="font-mono text-lg font-medium">{order.number}</span></>} description={<Origin order={order} />} className="mb-4" />
      <OrderForm key={order.id} order={order} onSaved={saved} onBack={leave} />
    </>
  )
}

/** Al guardarlo se ve su detalle en la lista; sin guardar, se vuelve a donde se estaba. */
function NewOrder({ orders }: { orders: Order[] }) {
  const navigate = useNavigate()
  if (!can("orders", "edit")) return <Navigate to="/pedidos" replace />
  const leave = () => void (window.history.state?.idx > 0 ? navigate(-1) : navigate("/pedidos", { replace: true }))
  const saved = (created: Order) => {
    listMemory.saved = { order: created, readWith: orders }
    navigate(orderLink(created.number), { replace: true })
  }
  return (
    <>
      <Button
        variant="link"
        className="mb-1 h-11 px-0"
        nativeButton={false}
        render={<Link to="/pedidos" onClick={e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); leave() } }} />}
      >
        <ArrowLeft />{t.back}
      </Button>
      <PageHeader title={t.newTitle} description={t.newDescription} className="mb-4" />
      <OrderForm key={newOrderLink} onSaved={saved} onBack={leave} />
    </>
  )
}

/** De dónde vino el pedido: de Pedix (con su número y el link para ver todo lo que mandó) o cargado acá. */
function Origin({ order }: { order: Order }) {
  if (order.source !== "pedix") {
    return <span className="inline-flex items-center gap-1.5"><PenLine className="size-3.5" aria-hidden="true" />{t.origin.manual}</span>
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <ShoppingBag className="size-3.5" aria-hidden="true" />
      {t.origin.pedix}
      {order.externalRef && <> · {fill(t.origin.pedixRef, { ref: order.externalRef })}</>}
      {order.externalUrl && (
        <>
          {" · "}
          <a href={order.externalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
            {t.origin.open}<ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        </>
      )}
    </span>
  )
}
