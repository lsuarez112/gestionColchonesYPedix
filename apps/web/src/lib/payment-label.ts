import type { Order } from "@/api/types"
import labels from "@/data/labels.json"

/** Cómo paga. Un medio que el gestor no conoce se nombra como en Pedix. */
export function paymentLabel({ paymentMethod, externalPaymentMethod: name }: Pick<Order, "paymentMethod" | "externalPaymentMethod">) {
  if (paymentMethod !== "other" || !name) return labels.paymentMethod[paymentMethod]
  return labels.pedixPaymentMethod[name as keyof typeof labels.pedixPaymentMethod] ?? name
}
