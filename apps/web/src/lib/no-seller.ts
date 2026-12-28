// Pedidos sin vendedor. Donde se agrupa o filtra por vendedor, cuentan como uno más con este id. Sin imports del alias:
// lo usan los tests.
import type { Order, Seller } from "@/api/types"

/** No choca con un vendedor: los ids son letras, números y guiones. */
export const NO_SELLER = "~"
export const sellerIdOf = (order: Pick<Order, "sellerId">) => order.sellerId ?? NO_SELLER

/** Los vendedores y, si hay pedidos sin ninguno, una fila más para ellos: así los totales por vendedor cierran. */
export const withNoSeller = (sellers: Seller[], orders: Order[], name: string): Seller[] =>
  orders.some(o => o.sellerId === null)
    ? [...sellers, {
        id: NO_SELLER, name, publicName: "", zone: "", connection: "ok", minutesSinceRead: 0, contactName: "", phone: "", series: 0,
        color: "var(--muted-foreground)", storeUrl: "", adminUrl: "", storeIds: [], pedixEstablishmentId: null, active: true,
      }]
    : sellers
