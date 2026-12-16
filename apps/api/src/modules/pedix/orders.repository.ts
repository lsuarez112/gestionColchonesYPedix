import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { orderItems, orders, pedixEvents } from "../../db/schema.ts";
import { importOrder } from "./inbox.ts";
import type { DestinoEventos, EventoPedix, PedidoPedix, Recepcion } from "./types.ts";

/**
 * Persistencia idempotente de los eventos de Pedix (Pub/Sub entrega al menos una vez).
 *
 * Todo ocurre en una transacción:
 *  1. Se guarda el evento con su payload crudo. Si el `message_id` ya existe es una reentrega:
 *     no se hace nada más.
 *  2. Si el pedido se pudo leer, se inserta o actualiza por (tienda, número de Pedix). Un evento
 *     publicado antes que el último aplicado no pisa los datos más nuevos.
 *  3. Si no se pudo leer, el evento queda `failed` con el motivo, listo para reprocesar.
 *
 * Con eso confirmado, el pedido se pasa al gestor en otra transacción (inbox.ts). Si ese paso falla, el webhook
 * responde 500 y la próxima entrega, aunque sea repetida, lo vuelve a intentar.
 */
export function crearRepositorioPedidos(db: Db): DestinoEventos {
  return {
    async recibir(evento) {
      const guardado = await db.transaction(async (tx): Promise<Guardado> => {
        const problema = motivoDeRechazo(evento);

        const nuevos = await tx
          .insert(pedixEvents)
          .values({
            messageId: evento.messageId,
            eventType: evento.eventType,
            establishmentId: evento.establishmentId,
            documentId: evento.documentId,
            payload: evento.crudo,
            status: problema ? "failed" : "processed",
            error: problema,
          })
          .onConflictDoNothing({ target: pedixEvents.messageId })
          .returning({ id: pedixEvents.id });

        // Primero el motivo: un mensaje ilegible sigue siéndolo cuando se repite.
        if (problema !== null || !evento.pedido) return { result: "failed", error: problema ?? "evento sin pedido" };
        if (nuevos.length === 0) return { result: "duplicate" };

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
          // xmax es 0 en una fila recién insertada y distinto de 0 si se actualizó.
          .returning({ id: orders.id, nuevo: sql<boolean>`(xmax = 0)` });

        const aplicado = aplicados[0];
        if (!aplicado) return { result: "outdated" };
        const orderId = aplicado.id;

        await tx.delete(orderItems).where(eq(orderItems.orderId, orderId));
        const items = itemsDe(pedido, orderId);
        if (items.length > 0) await tx.insert(orderItems).values(items);
        return { result: aplicado.nuevo ? "created" : "updated" };
      });
      if (guardado.result === "failed") return guardado;

      const [pedido] = await db
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.establishmentId, evento.establishmentId!), eq(orders.pedixOrderId, String(evento.pedido!.id))));
      return { ...guardado, gestor: await importOrder(db, pedido!.id) };
    },
  };
}

type Guardado = { result: "created" | "updated" | "duplicate" | "outdated" } | { result: "failed"; error: string };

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
