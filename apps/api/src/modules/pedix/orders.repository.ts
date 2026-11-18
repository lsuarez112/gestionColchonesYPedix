import { eq, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { orderItems, orders, pedixEvents } from "../../db/schema.ts";
import type { DestinoEventos, EventoPedix, PedidoPedix } from "./types.ts";

/**
 * Persistencia idempotente de los eventos de Pedix (Pub/Sub entrega al menos una vez).
 *
 * Todo ocurre en una transacción:
 *  1. Se guarda el evento con su payload crudo. Si el `message_id` ya existe es una reentrega:
 *     no se hace nada más.
 *  2. Si el pedido se pudo leer, se inserta o actualiza por (tienda, número de Pedix). Un evento
 *     publicado antes que el último aplicado no pisa los datos más nuevos.
 *  3. Si no se pudo leer, el evento queda `failed` con el motivo, listo para reprocesar.
 */
export function crearRepositorioPedidos(db: Db): DestinoEventos {
  return {
    async recibir(evento) {
      await db.transaction(async (tx) => {
        const problema = motivoDeRechazo(evento);

        const nuevos = await tx
          .insert(pedixEvents)
          .values({
            messageId: evento.messageId,
            eventType: evento.eventType,
            establishmentId: evento.establishmentId,
            documentId: evento.documentId,
            payload: evento.crudo,
            status: problema ? "failed" : "pending",
            error: problema,
          })
          .onConflictDoNothing({ target: pedixEvents.messageId })
          .returning({ id: pedixEvents.id });

        if (nuevos.length === 0 || problema || !evento.pedido) return;

        const pedido = evento.pedido;
        const publicado = aFecha(publishTime(evento.crudo));
        const valores = {
          establishmentId: evento.establishmentId!,
          pedixOrderId: String(pedido.id),
          totalAmount: pedido.totalAmount ?? null,
          finalAmount: pedido.finalAmount ?? null,
          deliveryCost: pedido.deliveryCost ?? null,
          couponDiscount: pedido.coupon?.discount ?? null,
          paymentMethod: pedido.paymentMethod ?? null,
          isDelivery: pedido.isDelivery ?? null,
          customerName: pedido.personalInformation?.name ?? null,
          customerPhone: pedido.personalInformation?.phone ?? null,
          customerAddress: pedido.personalInformation?.address ?? null,
          observations: pedido.observations ?? null,
          createdAtPedix: aFecha(pedido.created),
          publishedAt: publicado,
          raw: pedido,
        };

        const { establishmentId: _e, pedixOrderId: _p, ...actualizables } = valores;
        const aplicados = await tx
          .insert(orders)
          .values(valores)
          .onConflictDoUpdate({
            target: [orders.establishmentId, orders.pedixOrderId],
            set: { ...actualizables, updatedAt: sql`now()` },
            // Solo si este evento no es anterior al último aplicado.
            setWhere: publicado
              ? or(isNull(orders.publishedAt), lte(orders.publishedAt, publicado))
              : isNull(orders.publishedAt),
          })
          .returning({ id: orders.id });

        const orderId = aplicados[0]?.id;
        if (orderId === undefined) return; // evento viejo: el pedido ya tiene datos más nuevos

        await tx.delete(orderItems).where(eq(orderItems.orderId, orderId));
        const items = itemsDe(pedido, orderId);
        if (items.length > 0) await tx.insert(orderItems).values(items);
      });
    },
  };
}

function motivoDeRechazo(evento: EventoPedix): string | null {
  if (evento.errorDeLectura) return evento.errorDeLectura;
  if (!evento.pedido) return "evento sin pedido";
  if (!evento.establishmentId) return "evento sin establishmentId";
  return null;
}

function itemsDe(pedido: PedidoPedix, orderId: number) {
  return pedido.cartItems.map((item, i) => ({
    orderId,
    position: i,
    pedixItemId: item.id === undefined ? null : String(item.id),
    productId: item.productId === undefined ? null : String(item.productId),
    productName: item.productName ?? null,
    price: item.price ?? null,
    qty: item.qty ?? null,
    details: item.details ?? null,
    observations: item.observations ?? null,
    selectedOptions: item.selectedOptions ?? null,
    selectedPresentation: item.selectedPresentation ?? null,
  }));
}

function publishTime(crudo: unknown): unknown {
  return (crudo as { message?: { publishTime?: unknown } } | null)?.message?.publishTime;
}

/**
 * La documentación de Pedix no fija el formato de las fechas. Se aceptan los habituales (ISO,
 * milisegundos, timestamp de Firestore); cualquier otro queda en null y el valor original sigue en `raw`.
 */
export function aFecha(valor: unknown): Date | null {
  let fecha: Date | null = null;
  if (typeof valor === "string" || typeof valor === "number") {
    fecha = new Date(valor);
  } else if (valor && typeof valor === "object") {
    const v = valor as Record<string, unknown>;
    const segundos = v._seconds ?? v.seconds;
    if (typeof segundos === "number") fecha = new Date(segundos * 1000);
  }
  return fecha && !Number.isNaN(fecha.getTime()) ? fecha : null;
}

/** Eventos que quedaron sin procesar o con error, para el worker y para diagnóstico. */
export const eventosPorEstado = (db: Db, estado: "pending" | "failed") =>
  db.select().from(pedixEvents).where(eq(pedixEvents.status, estado)).orderBy(pedixEvents.receivedAt);
