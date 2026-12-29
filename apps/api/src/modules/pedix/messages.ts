/*
 * Los mensajes de Pedix como llegaron, para verlos y copiarlos. Están enteros en `pedix_events`: el sobre de Pub/Sub,
 * con el pedido en base64 adentro de `message.data`. Acá se devuelve ya decodificado.
 */
import { and, desc, eq, type SQL } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { orders, pedixEvents, salesOrders } from "../../db/schema.ts";
import { notFound, parse } from "../manager/http.ts";
import { scopeWhere, sellerScope } from "../manager/permissions.ts";

const id = z.coerce.number().int().positive().optional();
/** De qué: un pedido del gestor, uno de la bandeja o un mensaje suelto que no se pudo leer. */
const messagesQuery = z.object({ order: id, inbox: id, event: id }).refine((q) => Object.values(q).filter((v) => v !== undefined).length === 1);

/** El sobre con `data` decodificado; si no es JSON, queda el texto original. */
function readable(payload: unknown, isAdmin: boolean) {
  const { message, ...envelope } = payload as { message?: Record<string, unknown> };
  let data: unknown = message?.data;
  try {
    data = JSON.parse(Buffer.from(String(data), "base64").toString("utf8"));
  } catch {
    // Se muestra como llegó.
  }
  // Hablan de la cuenta de Pedix, no del pedido, y no está documentado qué traen.
  if (!isAdmin && data && typeof data === "object") {
    const { accountDetails: _a, integration: _i, ...own } = data as Record<string, unknown>;
    data = own;
  }
  return { ...envelope, message: { ...message, data } };
}

export function pedixMessagesRoutes(app: FastifyInstance, db: Db, ownAccount: (req: FastifyRequest, column: AnyPgColumn) => Promise<SQL | undefined>) {
  app.get("/pedix/messages", { config: { can: [["orders", "view"]] } }, async (req) => {
    const { order, inbox, event } = parse(messagesQuery, req.query);
    const own = await ownAccount(req, orders.establishmentId);
    let where: SQL | undefined;
    if (event !== undefined) {
      // Sin leer, no se sabe de quién es: solo para quien ve todos.
      where = and(eq(pedixEvents.id, event), own && eq(pedixEvents.id, -1));
    } else {
      const account = { establishmentId: orders.establishmentId, documentId: orders.documentId };
      const [source] = order !== undefined
        ? await db.select(account).from(orders).innerJoin(salesOrders, eq(salesOrders.id, orders.salesOrderId)).where(and(eq(salesOrders.id, order), scopeWhere(sellerScope(req.user), salesOrders.sellerId)))
        : await db.select(account).from(orders).where(and(eq(orders.id, inbox!), own));
      if (!source) throw notFound("ese pedido de Pedix");
      where = and(eq(pedixEvents.establishmentId, source.establishmentId), eq(pedixEvents.documentId, source.documentId));
    }
    const rows = await db.select().from(pedixEvents).where(where).orderBy(desc(pedixEvents.receivedAt), desc(pedixEvents.id)).limit(20);
    if (rows.length === 0) throw notFound("ese mensaje de Pedix");
    return rows.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      receivedAt: e.receivedAt,
      error: e.error,
      // Como texto: así el cliente lo muestra tal cual, sin convertir las fechas.
      json: JSON.stringify(readable(e.payload, req.user.role === "admin"), null, 2),
    }));
  });
}
