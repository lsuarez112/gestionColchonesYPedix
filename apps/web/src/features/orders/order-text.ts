// El pedido como texto, para mandárselo al cliente por WhatsApp o copiarlo. Los asteriscos son negrita en WhatsApp.
import type { Order, Seller } from "@/api/types"
import labels from "@/data/labels.json"
import { fill, formatCurrency, formatPhone } from "@/lib/format"
import { paymentLabel } from "@/lib/payment-label"
import copy from "./copy.json"
import { itemLabel, lineTotal } from "./order-rules"
import { formatDeliveryDate } from "./remito"

const t = copy.text

/** Artículos, total, entrega y pago. */
function body(order: Order, { store, payUrl }: { store: string; payUrl?: string }) {
  const when = [order.deliveryDate && formatDeliveryDate(order.deliveryDate), order.deliverySlot].filter(Boolean).join(", ")
  return [
    ...order.items.map(i => `• ${i.quantity} × ${itemLabel(i)}${i.details ? ` (${i.details})` : ""}: ${i.bonus ? t.bonus : formatCurrency(lineTotal(i))}`),
    order.shippingFree ? `• ${t.shipping}: ${t.shippingFree}` : order.shippingCost > 0 ? `• ${t.shipping}: ${formatCurrency(order.shippingCost)}` : null,
    order.adjustment ? `• ${order.adjustment < 0 ? t.discounts : t.surcharges}: ${formatCurrency(order.adjustment)}` : null,
    `*${t.total}: ${formatCurrency(order.total)}*`,
    "",
    `${t.delivery}: ${labels.deliveryMethod[order.deliveryMethod]}`,
    order.deliveryMethod === "pickup" ? `${t.pickup}: ${store}` : order.customerAddress ? `${t.address}: ${order.customerAddress}` : null,
    when ? `${t.date}: ${when}` : null,
    order.deliveryNote ? `${t.note}: ${order.deliveryNote}` : null,
    `${t.payment}: ${paymentLabel(order)}`,
    payUrl ? `${t.payLink}: ${payUrl}` : null,
  ]
}

const lines = (list: (string | null)[]) => list.filter(line => line !== null).join("\n")

/** Para copiar: el número, quién es el cliente y el pedido entero. */
export const orderText = (order: Order, options: { store: string; payUrl?: string }) =>
  lines([
    `*${fill(t.title, { number: order.number })}*`,
    `${t.customer}: ${order.customerName}`,
    order.customerPhone ? `${t.phone}: ${formatPhone(order.customerPhone)}` : null,
    order.customerDni ? `${t.dni}: ${Number(order.customerDni).toLocaleString("es-AR")}` : null,
    order.customerEmail ? `${t.email}: ${order.customerEmail}` : null,
    "",
    ...body(order, options),
  ])

/** Para el cliente: el saludo, con el nombre con que se presenta el vendedor, y el pedido sin número. */
export const customerMessage = (order: Order, { seller, ...options }: { seller?: Seller; store: string; payUrl?: string }) =>
  fill(seller ? t.greeting : t.greetingNoSeller, { name: order.customerName.split(" ")[0], seller: seller?.publicName || seller?.name || "" }) + "\n\n" + lines(body(order, options))
