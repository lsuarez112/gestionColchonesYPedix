/** Pedido de ejemplo con la forma de `afterData` que describe la documentación de Pedix. Datos ficticios. */
export const pedidoDeEjemplo = {
  id: 1043,
  created: "2026-11-18T15:04:05.000Z",
  establishmentId: "establecimiento-de-prueba",
  totalAmount: 531900,
  deliveryCost: 8000,
  finalAmount: 539900,
  paymentMethod: "MERCADOPAGO",
  isDelivery: true,
  coupon: { discount: 0 },
  observations: "Tocar timbre",
  personalInformation: { name: "Cliente De Prueba", phone: "5493510000000", address: "Calle Falsa 123" },
  cartItems: [
    {
      id: "item-1",
      productId: "COL-140",
      productName: "Colchón Resortes Premium 140×190",
      price: 489900,
      qty: 1,
      details: "",
      observations: "",
      selectedOptions: [{ option: { id: "opt-1" }, items: [{ id: "it-1", name: "Funda", price: 0, quantity: 1 }] }],
      selectedPresentation: null,
    },
    { id: "item-2", productId: "PRO-IMP", productName: "Protector impermeable 140×190", price: 42000, qty: 1 },
  ],
};

type OpcionesPush = {
  messageId?: string;
  /** TODO(pedix): los eventType reales todavía no están confirmados; este valor es solo de prueba. */
  eventType?: string;
  afterData?: unknown;
};

/** Arma el cuerpo de un push de Pub/Sub como el que manda Pedix. */
export function armarPush({ messageId = "msg-prueba-1", eventType = "prueba", afterData = pedidoDeEjemplo }: OpcionesPush = {}) {
  const datos = { accountDetails: {}, beforeData: null, afterData, integration: {} };
  const pedido = afterData as { id?: unknown; establishmentId?: unknown } | null;
  return {
    message: {
      data: Buffer.from(JSON.stringify(datos), "utf8").toString("base64"),
      messageId,
      publishTime: new Date().toISOString(),
      attributes: {
        provider: "pedix",
        eventType,
        topic: "orders",
        documentId: String(pedido?.id ?? ""),
        establishmentId: String(pedido?.establishmentId ?? ""),
      },
    },
    subscription: "projects/prueba/subscriptions/prueba",
  };
}
