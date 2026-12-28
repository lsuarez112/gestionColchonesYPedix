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

/** El ejemplo que mandó Pedix el 28/12/2026, con presentación, opción, descuento y cupón. */
export const ejemploDePedix = {
  id: 1179,
  created: "2026-12-28T17:30:00.000Z",
  establishmentId: "JMnIks6JiZ69IPjNGEIv",
  status: "new",
  personalInformation: { name: "Cliente Ejemplo", phone: "+5493510000000", address: "Calle Falsa 123, Córdoba" },
  isDelivery: true,
  deliveryCost: 8000,
  totalAmount: 289000,
  totalProductDiscount: 30000,
  promotionDiscount: 0,
  paymentMethodDiscount: 0,
  coupon: { code: "HOGAR10", discount: 25900 },
  finalAmount: 241100,
  paymentMethod: "MERCADOPAGO_LINK",
  paymentStatus: "PENDING",
  paidAmount: 0,
  payments: [],
  digitalPayment: { type: "link", provider: "mercadopago", status: "PENDING" },
  observations: "",
  customFields: [],
  cartItems: [
    {
      id: "item-1",
      productId: "producto-colchon",
      productName: "Colchón de espuma",
      price: null,
      priceDiscount: null,
      qty: 1,
      details: "",
      observations: "",
      selectedPresentation: {
        option: { id: "presentaciones" },
        items: [{ id: "presentacion-2-plazas", name: "2 plazas", sku: "COL-2P", price: 250000, priceDiscount: 220000, quantity: 1 }],
      },
      selectedOptions: [
        {
          option: { id: "opcion-funda" },
          items: [{ id: "funda-impermeable", name: "Funda impermeable", sku: "FUN-IMP", price: 15000, priceDiscount: null, quantity: 1 }],
        },
      ],
    },
    {
      id: "item-2",
      productId: "producto-almohada",
      productName: "Almohada",
      sku: "ALM-01",
      price: 12000,
      priceDiscount: null,
      qty: 2,
      details: "",
      observations: "",
      selectedPresentation: null,
      selectedOptions: null,
    },
  ],
};

type OpcionesPush = {
  messageId?: string;
  /** Pedix manda create, update y delete. */
  eventType?: string;
  /** El de Pedix no es el número del pedido. */
  documentId?: string;
  afterData?: unknown;
  beforeData?: unknown;
  publishTime?: string;
};

/** Arma el cuerpo de un push de Pub/Sub como el que manda Pedix. */
export function armarPush({ messageId = "msg-prueba-1", eventType = "prueba", documentId, afterData = pedidoDeEjemplo, beforeData = null, publishTime = new Date().toISOString() }: OpcionesPush = {}) {
  const datos = { accountDetails: {}, beforeData, afterData, integration: {} };
  const pedido = (afterData ?? beforeData) as { id?: unknown; establishmentId?: unknown } | null;
  return {
    message: {
      data: Buffer.from(JSON.stringify(datos), "utf8").toString("base64"),
      messageId,
      publishTime,
      attributes: {
        provider: "pedix",
        eventType,
        topic: "orders",
        documentId: documentId ?? String(pedido?.id ?? ""),
        establishmentId: String(pedido?.establishmentId ?? ""),
      },
    },
    subscription: "projects/prueba/subscriptions/prueba",
  };
}
