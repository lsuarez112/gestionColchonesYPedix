import { and, asc, DrizzleQueryError, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { orderItems, orders, pedixEvents } from "../../db/schema.ts";
import { decodificarMensaje } from "./decodeMessage.ts";
import { importOrder } from "./inbox.ts";
import { sobrePubSub } from "./types.ts";
import type { DestinoEventos, EventoPedix, PedidoPedix, Recepcion } from "./types.ts";

/**
 * Persistencia idempotente de los eventos de Pedix (Pub/Sub entrega al menos una vez).
 *
 * Todo ocurre en una transacción:
 *  1. Se guarda el evento con su payload crudo. Si el `message_id` ya existe es una reentrega:
 *     no se hace nada más.
 *  2. Si el pedido se pudo leer, se inserta o actualiza por (tienda, documentId). Un evento publicado antes que
 *     el último aplicado no pisa los datos más nuevos, ni un `create` que llega después de un `update`.
 *  3. Si no se pudo leer, o la base rechaza sus datos, el evento queda `failed` con el motivo. Al arrancar una versión
 *     nueva se vuelven a leer (`reprocesarFallidos`).
 *
 * Con eso confirmado, el pedido se pasa al gestor en otra transacción (inbox.ts). Si ese paso falla, el webhook
 * responde 500 y la próxima entrega, aunque sea repetida, lo vuelve a intentar.
 */
export function crearRepositorioPedidos(db: Db): DestinoEventos {
  return {
    async recibir(evento) {
      const guardar = (tx: Db, problema: string | null) =>
        tx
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

      const transaccion = db.transaction(async (tx): Promise<Guardado> => {
        const problema = motivoDeRechazo(evento);
        const nuevos = await guardar(tx, problema);

        // Primero el motivo: un mensaje ilegible sigue siéndolo cuando se repite.
        if (problema !== null || !evento.pedido) return { result: "failed", error: problema ?? "evento sin pedido" };
        if (nuevos.length === 0) return { result: "duplicate" };
        return aplicar(tx, evento, evento.pedido);
      });
      const guardado = await transaccion.catch(async (error): Promise<Guardado> => {
        const problema = datoRechazado(error);
        if (!problema) throw error;
        // Reintentar no lo arregla: se guarda el crudo y se confirma, así no frena a los demás pedidos.
        await guardar(db, problema);
        return { result: "failed", error: problema };
      });
      if (guardado.result === "failed") return guardado;

      return { ...guardado, gestor: await importar(db, evento) };
    },
  };
}

async function importar(db: Db, evento: EventoPedix) {
  const [pedido] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.establishmentId, evento.establishmentId!), eq(orders.documentId, evento.documentId!)));
  return importOrder(db, pedido!.id);
}

/**
 * Con `update` activo también llegan cambios de pedidos de antes de conectar el gestor, que ya se manejaron en otro lado:
 * si es la primera noticia de un pedido y tiene más de estos días, no se crea. Más corto dejaría afuera uno cuyo `create`
 * se perdió: Pedix guarda los mensajes 7 días.
 */
const DIAS_PARA_CREAR_CON_UPDATE = 7;

/** Inserta o actualiza el pedido de la bandeja con lo que trae el evento. */
async function aplicar(tx: Db, evento: EventoPedix, pedido: PedidoPedix): Promise<Guardado> {
  const publicado = aFecha(publishTime(evento.crudo));
  const valores = {
    establishmentId: evento.establishmentId!,
    documentId: evento.documentId!,
    pedixOrderId: String(pedido.id),
    totalAmount: pedido.totalAmount ?? null,
    finalAmount: pedido.finalAmount ?? null,
    deliveryCost: pedido.deliveryCost ?? null,
    couponDiscount: pedido.coupon?.discount ?? null,
    paymentMethod: pedido.paymentMethod ?? null,
    paymentStatus: pedido.paymentStatus?.trim().toUpperCase() || null,
    paidAmount: pedido.paidAmount ?? null,
    cancelled: evento.cancelado,
    isDelivery: pedido.isDelivery ?? null,
    customerName: pedido.personalInformation?.name ?? null,
    customerPhone: pedido.personalInformation?.phone ?? null,
    customerAddress: pedido.personalInformation?.address ?? null,
    observations: pedido.observations ?? null,
    createdAtPedix: aFecha(pedido.created),
    publishedAt: publicado,
    raw: evento.pedidoCrudo,
  };
  const viejo =
    evento.eventType === "update" && valores.createdAtPedix !== null &&
    (publicado ?? new Date()).getTime() - valores.createdAtPedix.getTime() > DIAS_PARA_CREAR_CON_UPDATE * 86_400_000;

  const { establishmentId: _e, documentId: _d, ...actualizables } = valores;
  const aplicados = await tx
    .insert(orders)
    .values({ ...valores, dismissedAt: viejo ? new Date() : null })
    .onConflictDoUpdate({
      target: [orders.establishmentId, orders.documentId],
      set: { ...actualizables, updatedAt: sql`now()` },
      // Solo si este evento no es anterior al último aplicado. Un `create` siempre lo es, aunque se haya reenviado después.
      setWhere: evento.eventType === "create" ? sql`false` : publicado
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
}

/** El motivo, si Postgres rechazó un valor (clase 22: fuera de rango o de formato). Sin el valor: puede ser un dato personal. */
function datoRechazado(error: unknown): string | null {
  const code = error instanceof DrizzleQueryError ? String((error.cause as { code?: string } | undefined)?.code ?? "") : "";
  return code.startsWith("22") ? `la base no admite un valor (${code})` : null;
}

/**
 * Vuelve a leer los eventos que quedaron `failed`, por si esta versión ya los entiende. Pedix no los reenvía: se les
 * respondió 200. Devuelve cuántos se recuperaron.
 */
export async function reprocesarFallidos(db: Db): Promise<number> {
  const fallidos = await db.select({ id: pedixEvents.id, payload: pedixEvents.payload }).from(pedixEvents).where(eq(pedixEvents.status, "failed")).orderBy(asc(pedixEvents.id)).limit(1000);
  let recuperados = 0;
  for (const { id, payload } of fallidos) {
    const sobre = sobrePubSub.safeParse(payload);
    if (!sobre.success) continue;
    const evento = decodificarMensaje(sobre.data, payload);
    const { pedido, establishmentId } = evento;
    if (motivoDeRechazo(evento) || !pedido) continue;
    try {
      await db.transaction(async (tx) => {
        await aplicar(tx, evento, pedido);
        await tx.update(pedixEvents).set({ status: "processed", error: null, establishmentId, documentId: evento.documentId }).where(eq(pedixEvents.id, id));
      });
    } catch (error) {
      if (datoRechazado(error)) continue;
      throw error;
    }
    recuperados++;
    await importar(db, evento);
  }
  return recuperados;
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
    pedixItemId: item.id,
    productId: item.productId,
    productName: item.productName,
    sku: item.sku,
    price: item.price,
    priceDiscount: item.priceDiscount,
    qty: item.qty,
    details: item.details,
    observations: item.observations,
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
    // Un número chico son segundos: en milisegundos caería en 1970.
    fecha = new Date(typeof valor === "number" && Math.abs(valor) < 1e11 ? valor * 1000 : valor);
  } else if (valor && typeof valor === "object") {
    const v = valor as Record<string, unknown>;
    const segundos = v._seconds ?? v.seconds;
    if (typeof segundos === "number") fecha = new Date(segundos * 1000);
  }
  return fecha && !Number.isNaN(fecha.getTime()) ? fecha : null;
}
