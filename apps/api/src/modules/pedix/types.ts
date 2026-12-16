import { z } from "zod";
import type { Importacion } from "./inbox.ts";

/*
 * Tipos del contacto con Pedix. La plataforma avisa que sus APIs pueden cambiar, así que los
 * esquemas son tolerantes: se exige lo mínimo para identificar el pedido y el resto es opcional
 * y conserva los campos desconocidos. El payload crudo se guarda siempre aparte.
 */

/** Sobre estándar de un push de Google Cloud Pub/Sub. */
export const sobrePubSub = z.object({
  message: z.looseObject({
    data: z.string().min(1),
    messageId: z.string().min(1),
    attributes: z.record(z.string(), z.string()).default({}),
    publishTime: z.string().optional(),
  }),
  subscription: z.string().optional(),
});
export type SobrePubSub = z.infer<typeof sobrePubSub>;

const itemOpcion = z.looseObject({
  id: z.union([z.string(), z.number()]).optional(),
  name: z.string().optional(),
  price: z.number().optional(),
  quantity: z.number().optional(),
});

const itemCarrito = z.looseObject({
  id: z.union([z.string(), z.number()]).optional(),
  productId: z.union([z.string(), z.number()]).optional(),
  productName: z.string().optional(),
  price: z.number().optional(),
  qty: z.number().optional(),
  details: z.string().nullish(),
  observations: z.string().nullish(),
  selectedOptions: z
    .array(
      z.looseObject({
        option: z.looseObject({ id: z.union([z.string(), z.number()]).optional() }).optional(),
        items: z.array(itemOpcion).optional(),
      }),
    )
    .nullish(),
  selectedPresentation: z.unknown().optional(),
});

/** El pedido completo, tal como viene en `afterData`. */
export const pedidoPedix = z.looseObject({
  id: z.union([z.number(), z.string()]),
  establishmentId: z.string().optional(),
  created: z.unknown().optional(),
  deliveryCost: z.number().nullish(),
  finalAmount: z.number().nullish(),
  totalAmount: z.number().nullish(),
  // Hoy CASH | MERCADOPAGO | CARD, pero Pedix lo marca como provisorio: no se restringe.
  paymentMethod: z.string().nullish(),
  isDelivery: z.boolean().nullish(),
  coupon: z.looseObject({ discount: z.number().nullish() }).nullish(),
  observations: z.string().nullish(),
  personalInformation: z
    .looseObject({
      name: z.string().nullish(),
      phone: z.string().nullish(),
      address: z.string().nullish(),
    })
    .nullish(),
  cartItems: z.array(itemCarrito).default([]),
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
  /** Cuerpo completo del push, sin tocar. */
  crudo: unknown;
  /** `message.data` decodificado, o null si no era JSON. */
  datos: unknown;
  pedido: PedidoPedix | null;
  /** Motivo por el que no se pudo leer el pedido, si pasó. */
  errorDeLectura: string | null;
};

/** Qué pasó con un evento:
 *   created    pedido nuevo.
 *   updated    el pedido ya existía y se actualizó.
 *   duplicate  reentrega de un mensaje ya recibido: no se hizo nada.
 *   outdated   el pedido ya tiene datos más nuevos: solo se guardó el evento.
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
