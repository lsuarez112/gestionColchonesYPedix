/*
 * Pedidos de prueba, para ver la integración sin esperar a Pedix. Arma el mismo push que mandaría Pub/Sub y lo entrega
 * por el camino del webhook: se lee, se guarda y se pasa al gestor igual que uno real. Lo único que no se prueba es la
 * firma de Google.
 */
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNotNull, like, notInArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { orderItems, orders, paymentLinks, pedixEvents, salesOrders, stockDocuments, stockMovements } from "../../db/schema.ts";
import { parse } from "../manager/http.ts";
import { decodificarMensaje } from "./decodeMessage.ts";
import { sobrePubSub, TEST_PREFIX, type DestinoEventos } from "./types.ts";
import { mensaje } from "./webhook.route.ts";

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

const MESSAGE_PREFIX = "simulador-";

/** Acepta el pedido solo, el contenido del mensaje (`afterData`) o el push entero, con `message.data` en base64. */
export function simulatedPush(body: Json) {
  const envelope = isObject(body.message) ? body.message : null;
  let data = body;
  if (envelope) {
    try {
      const decoded: unknown = JSON.parse(Buffer.from(String(envelope.data), "base64").toString("utf8"));
      if (!isObject(decoded)) return wrap(String(envelope.data ?? ""), envelope.attributes);
      data = decoded;
    } catch {
      // Ilegible: sigue tal cual, así se ve qué haría el webhook.
      return wrap(String(envelope.data ?? ""), envelope.attributes);
    }
  }
  // Con otro número y otro mensaje, probar con un pedido real no toca al verdadero ni hace que después se tome por repetido.
  const asTest = (order: unknown) => {
    const id = isObject(order) && (typeof order.id === "string" || typeof order.id === "number") ? String(order.id) : null;
    return isObject(order) && id ? { ...order, id: id.startsWith(TEST_PREFIX) ? id : `${TEST_PREFIX}${id}` } : order;
  };
  // `beforeData` también: al borrarse un pedido, es el único que viene.
  const content = "afterData" in data ? { ...data, afterData: asTest(data.afterData), beforeData: asTest(data.beforeData) } : { afterData: asTest(data) };
  return wrap(Buffer.from(JSON.stringify(content), "utf8").toString("base64"), envelope?.attributes);
}

function wrap(data: string, attributes: unknown) {
  // `documentId` sale del pedido: el del mensaje original es el número real.
  const { documentId: _real, ...rest } = isObject(attributes) ? attributes : {};
  return {
    message: { data, messageId: `${MESSAGE_PREFIX}${randomUUID()}`, publishTime: new Date().toISOString(), attributes: rest },
    subscription: "simulador",
  };
}

/** Borra las pruebas. Se conservan los pedidos que movieron stock, tienen un link de pago o un traslado: son parte de ese historial. */
const clearTests = (db: Db) =>
  db.transaction(async (tx) => {
    const isTest = and(eq(salesOrders.source, "pedix"), like(salesOrders.externalRef, `${TEST_PREFIX}%`));
    const all = await tx.select({ id: salesOrders.id }).from(salesOrders).where(isTest).for("update");
    const used = await Promise.all(
      [stockMovements, paymentLinks, stockDocuments].map((table) =>
        tx.selectDistinct({ id: table.orderId }).from(table).where(and(isNotNull(table.orderId), inArray(table.orderId, all.map((o) => o.id)))),
      ),
    );
    const kept = new Set(used.flat().map((r) => r.id));
    const gone = all.filter((o) => !kept.has(o.id)).map((o) => o.id);

    const inbox = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(like(orders.pedixOrderId, `${TEST_PREFIX}%`), kept.size ? notInArray(orders.id, tx.select({ id: orders.id }).from(orders).where(inArray(orders.salesOrderId, [...kept] as number[]))) : undefined));
    const inboxIds = inbox.map((o) => o.id);
    await tx.delete(orderItems).where(inArray(orderItems.orderId, inboxIds));
    await tx.delete(orders).where(inArray(orders.id, inboxIds));
    await tx.delete(salesOrders).where(inArray(salesOrders.id, gone));
    await tx.delete(pedixEvents).where(like(pedixEvents.messageId, `${MESSAGE_PREFIX}%`));
    return { deleted: gone.length, kept: kept.size };
  });

export function pedixSimulatorRoutes(app: FastifyInstance, db: Db, destino: DestinoEventos) {
  const admin = { config: { admin: true } };

  app.post("/pedix/simulate", { ...admin, bodyLimit: 1024 * 1024 }, async (req) => {
    const push = simulatedPush(parse(z.record(z.string(), z.unknown()), req.body));
    const recepcion = await destino.recibir(decodificarMensaje(parse(sobrePubSub, push), push));
    return { ...recepcion, message: mensaje(recepcion) };
  });
  app.post("/pedix/simulate/clear", admin, () => clearTests(db));
}
