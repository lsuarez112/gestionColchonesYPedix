import { z } from "zod";
import type { Importacion } from "./inbox.ts";

/*
 * Tipos del contacto con Pedix. La plataforma avisa que sus APIs pueden cambiar, así que los
 * esquemas son tolerantes: se exige lo mínimo para identificar el pedido y el resto es opcional
 * y conserva los campos desconocidos. El payload crudo se guarda siempre aparte.
 */

/** Con esto empieza el número de los pedidos del simulador (simulator.ts): nunca coincide con uno real. */
export const TEST_PREFIX = "PRUEBA-";
/** Cuenta del simulador que no es de ningún vendedor. */
export const TEST_ACCOUNT = "cuenta-de-prueba";

/** Sobre estándar de un push de Google Cloud Pub/Sub. Con `messageId` alcanza para guardarlo, aunque no traiga un pedido. */
export const sobrePubSub = z.object({
  message: z.looseObject({
    data: z.string().nullish().transform((v) => v ?? ""),
    messageId: z.string().min(1),
    attributes: z
      .record(z.string(), z.string())
      .nullish()
      .transform((v) => v ?? {}),
    publishTime: z.string().nullish(),
  }),
  subscription: z.string().nullish(),
});
export type SobrePubSub = z.infer<typeof sobrePubSub>;

/*
 * Lecturas que nunca fallan: un teléfono que llega como número o un campo en null no puede dejar afuera el pedido.
 * Lo que no se entiende queda en null; si es un precio, una cantidad o el envío, la bandeja lo marca (inbox.ts).
 */
const texto = z.unknown().optional().transform((v) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null));
/** Un número, o un texto con punto decimal ("42000.50"). "42.000" y "42.000,50" son ambiguos: no se adivinan. */
const leerNumero = (v: unknown, max: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d+(\.\d{1,2})?$/.test(v.trim()) ? Number(v) : NaN;
  return Math.abs(n) <= max ? n : null;
};
/** Lo que entra en numeric(14,2) y en numeric(12,3). */
export const leerImporte = (v: unknown) => leerNumero(v, 99_999_999_999);
const importe = z.unknown().optional().transform(leerImporte);
const cantidad = z.unknown().optional().transform((v) => leerNumero(v, 99_999_999));
const siNo = z.unknown().optional().transform((v) => (v === true || v === "true" ? true : v === false || v === "false" ? false : null));

const itemCarrito = z
  .looseObject({
    id: texto,
    productId: texto,
    productName: texto,
    sku: texto,
    price: importe,
    /** Si viene, es el precio que se cobra. */
    priceDiscount: importe,
    qty: cantidad,
    details: texto,
    observations: texto,
    selectedOptions: z.unknown().optional(),
    selectedPresentation: z.unknown().optional(),
  })
  // Un renglón que no es un objeto queda vacío, y la bandeja avisa que no se puede usar.
  .catch({ id: null, productId: null, productName: null, sku: null, price: null, priceDiscount: null, qty: null, details: null, observations: null, selectedOptions: null, selectedPresentation: null });

/** El pedido, leído de `afterData`. Solo se exige el número. */
export const pedidoPedix = z.looseObject({
  id: z.union([z.number(), z.string().min(1)]),
  establishmentId: texto,
  created: z.unknown().optional(),
  deliveryCost: importe,
  finalAmount: importe,
  totalAmount: importe,
  status: texto,
  // Lista abierta: la tienda puede tener un medio propio, y llega con el nombre que le puso.
  paymentMethod: texto,
  /** Pagado es solo PAID; en PARTIAL, `paidAmount` es lo ya cobrado. */
  paymentStatus: texto,
  paidAmount: importe,
  isDelivery: siNo,
  coupon: z.looseObject({ discount: importe }).nullish().catch(null),
  observations: texto,
  personalInformation: z.looseObject({ name: texto, phone: texto, address: texto }).nullish().catch(null),
  cartItems: z.array(itemCarrito).catch([]),
});
export type PedidoPedix = z.infer<typeof pedidoPedix>;

/** Contenido de `message.data` una vez decodificado. */
export const datosEvento = z.looseObject({
  afterData: pedidoPedix,
  beforeData: z.unknown().optional(),
  accountDetails: z.unknown().optional(),
  integration: z.unknown().optional(),
});
export type DatosEvento = z.infer<typeof datosEvento>;

/** Lo que el webhook entrega para guardar: siempre el crudo, y el pedido si se pudo leer. */
export type EventoPedix = {
  messageId: string;
  eventType: string | null;
  establishmentId: string | null;
  documentId: string | null;
  /** El pedido se canceló o se borró en Pedix. */
  cancelado: boolean;
  /** Cuerpo completo del push, sin tocar. */
  crudo: unknown;
  /** `message.data` decodificado, o null si no era JSON. */
  datos: unknown;
  pedido: PedidoPedix | null;
  /** El pedido como llegó, con los campos que no se usan. */
  pedidoCrudo: unknown;
  /** Motivo por el que no se pudo leer el pedido, si pasó. */
  errorDeLectura: string | null;
};

/** Qué pasó con un evento:
 *   created    pedido nuevo.
 *   updated    el pedido ya existía y se actualizó.
 *   duplicate  reentrega de un mensaje ya recibido: no se hizo nada.
 *   outdated   el pedido ya estaba o tiene datos más nuevos: solo se guardó el evento.
 *   failed     no se pudo leer el pedido: se guardó el crudo con el motivo (`error`).
 */
export type Recepcion =
  | { result: "created" | "updated" | "duplicate" | "outdated"; gestor: Importacion }
  | { result: "failed"; error: string };

/**
 * Destino de los eventos recibidos. El webhook solo valida y entrega; la persistencia
 * idempotente (Fase 2) implementa esta interfaz.
 */
export interface DestinoEventos {
  recibir(evento: EventoPedix): Promise<Recepcion>;
}
