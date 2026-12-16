import { and, asc, desc, eq, gte, inArray, notInArray, or, type SQL } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { salesOrderItems, salesOrders, sellers, sellerStores, stores } from "../../db/schema.ts";
import { ApiError, daysAgo, idParam, invalid, lines, name, notFound, optionalText, padNumber, parse, price, slugId } from "./http.ts";
import { applyMovements, lockProducts, negative, stockLevels, type Line } from "./stock.ts";

const STATUSES = ["pending", "confirmed", "dispatched", "delivered", "cancelled"] as const;
type Status = (typeof STATUSES)[number];
/** La mercadería ya salió de la tienda. */
const isOut = (status: Status) => status === "dispatched" || status === "delivered";

const fields = z.object({
  storeId: slugId.optional(),
  customerName: name,
  customerPhone: z.string().trim().max(40),
  customerAddress: optionalText(300),
  deliveryMethod: z.enum(["delivery", "pickup"]),
  paymentMethod: z.enum(["bank_transfer", "mercado_pago", "credit_card", "cash_on_delivery"]),
  deliveryDate: z.iso.date().nullish(),
  deliverySlot: optionalText(60),
  notes: optionalText(2000),
  /** Sin precio se toma el del artículo. */
  items: lines({ price: price.optional() }),
});
const newOrder = fields.extend({ requestId: z.uuid(), sellerId: slugId });
const orderChanges = fields.extend({ claimedBy: z.uuid().nullable() }).partial();
const statusBody = z.object({ status: z.enum(STATUSES) });

/** Un pedido nuevo, cargado a mano (`requestId`) o llegado de Pedix (`source` + `externalRef`). */
export type NewOrder = Omit<z.output<typeof newOrder>, "requestId"> & { createdAt?: Date } & (
    | { requestId: string }
    | { source: "pedix"; externalRef: string }
  );

async function listOrders(db: Db, where: SQL | undefined) {
  const rows = await db.select().from(salesOrders).where(where).orderBy(desc(salesOrders.createdAt), desc(salesOrders.id));
  const itemRows = await db
    .select({ item: salesOrderItems })
    .from(salesOrderItems)
    .innerJoin(salesOrders, eq(salesOrders.id, salesOrderItems.orderId))
    .where(where)
    .orderBy(asc(salesOrderItems.sku));
  const itemsOf = Map.groupBy(itemRows, (r) => r.item.orderId);
  return rows.map(({ requestId: _r, remitoIssuedAt, ...order }) => {
    const items = (itemsOf.get(order.id) ?? []).map(({ item: { orderId: _o, ...item } }) => item);
    return {
      ...order,
      number: `#${padNumber(order.id)}`,
      items,
      total: Math.round(items.reduce((sum, i) => sum + i.price * i.quantity, 0) * 100) / 100,
      stockOut: isOut(order.status),
      remito: remitoIssuedAt && { number: `REM-${padNumber(order.id)}`, issuedAt: remitoIssuedAt },
    };
  });
}

const getOrder = async (db: Db, id: number) => (await listOrders(db, eq(salesOrders.id, id)))[0]!;

async function lockOrder(tx: Db, id: number) {
  const [order] = await tx.select().from(salesOrders).where(eq(salesOrders.id, id)).for("no key update");
  if (!order) throw notFound("ese pedido");
  return order;
}

/** La primera tienda del vendedor que cubre todo con lo disponible; si ninguna, la preferida. */
async function chooseStore(tx: Db, sellerId: string, items: Line[]) {
  const assigned = await tx
    .select({ id: stores.id, active: stores.active })
    .from(sellerStores)
    .innerJoin(stores, eq(stores.id, sellerStores.storeId))
    .where(eq(sellerStores.sellerId, sellerId))
    .orderBy(asc(sellerStores.position));
  const open = assigned.filter((s) => s.active);
  const levels = await stockLevels(tx, items.map((i) => i.sku));
  const chosen =
    open.find((s) => items.every((i) => levels(i.sku, s.id).available >= i.quantity)) ?? open[0] ?? assigned[0];
  if (!chosen) throw invalid("No existe ese vendedor.");
  return chosen.id;
}

/** Crea el pedido y reserva su stock. Repetir `requestId` o `externalRef` devuelve el que ya existe. */
export const createOrder = (db: Db, { items, ...input }: NewOrder) =>
  db.transaction(async (tx) => {
    // Bloquear primero: un reintento simultáneo espera acá y después encuentra el pedido creado.
    const catalog = await lockProducts(tx, items.map((i) => i.sku));
    const [existing] = await tx
      .select({ id: salesOrders.id })
      .from(salesOrders)
      .where(
        "requestId" in input
          ? eq(salesOrders.requestId, input.requestId)
          : and(eq(salesOrders.sellerId, input.sellerId), eq(salesOrders.externalRef, input.externalRef)),
      );
    if (existing) return getOrder(tx, existing.id);

    // "share": si lo están desactivando, espera y lo encuentra ya desactivado.
    const [seller] = await tx
      .select({ name: sellers.name, active: sellers.active })
      .from(sellers)
      .where(eq(sellers.id, input.sellerId))
      .for("share");
    if (seller?.active === false) {
      throw new ApiError(409, "seller_inactive", `${seller.name} está desactivado y no recibe pedidos nuevos.`);
    }

    const storeId = input.storeId ?? (await chooseStore(tx, input.sellerId, items));
    const [order] = await tx
      .insert(salesOrders)
      .values({ ...input, storeId })
      .returning({ id: salesOrders.id });
    await tx.insert(salesOrderItems).values(
      items.map((i) => {
        const product = catalog.get(i.sku)!;
        return { ...i, orderId: order!.id, name: product.name, price: i.price ?? product.price };
      }),
    );
    return getOrder(tx, order!.id);
  });

const updateOrder = (db: Db, id: number, { items, ...changes }: z.output<typeof orderChanges>) =>
  db.transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if ((items || changes.storeId) && (isOut(order.status) || order.status === "cancelled")) {
      throw new ApiError(409, "order_closed", "La mercadería ya salió o el pedido está cancelado: no se pueden cambiar los artículos ni la tienda.");
    }
    // `sellerId` a su mismo valor: un cuerpo sin cambios no es un error.
    await tx.update(salesOrders).set({ ...changes, sellerId: order.sellerId }).where(eq(salesOrders.id, id));
    if (items) {
      const catalog = await lockProducts(tx, items.map((i) => i.sku));
      const before = await tx.delete(salesOrderItems).where(eq(salesOrderItems.orderId, id)).returning();
      await tx.insert(salesOrderItems).values(
        items.map((i) => {
          // Lo que ya estaba en el pedido conserva el nombre y el precio con que se vendió.
          const source = before.find((b) => b.sku === i.sku) ?? catalog.get(i.sku)!;
          return { ...i, orderId: id, name: source.name, price: i.price ?? source.price };
        }),
      );
    }
    return getOrder(tx, id);
  });

export const setOrderStatus = (db: Db, id: number, status: Status, userId: string) =>
  db.transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (order.status !== status) {
      // "cancelled" es el último de la lista: se llega desde cualquiera y no se sale.
      if (STATUSES.indexOf(status) < STATUSES.indexOf(order.status)) {
        throw new ApiError(409, "invalid_transition", "El pedido ya avanzó y no puede volver a ese estado.");
      }
      if (isOut(status) !== isOut(order.status)) {
        const items = await tx
          .select({ sku: salesOrderItems.sku, quantity: salesOrderItems.quantity })
          .from(salesOrderItems)
          .where(eq(salesOrderItems.orderId, id));
        await applyMovements(tx, order.storeId, isOut(status) ? negative(items) : items, { userId, orderId: id });
      }
      await tx.update(salesOrders).set({ status }).where(eq(salesOrders.id, id));
    }
    return getOrder(tx, id);
  });

/**
 * Cancela los pedidos del vendedor cuya mercadería todavía no salió, y dice cuántos. Solo libera reservas: los ya
 * despachados siguen su curso, porque cancelarlos devolvería al stock algo que está en la calle.
 */
export async function cancelUnshipped(tx: Db, sellerId: string) {
  const cancelled = await tx
    .update(salesOrders)
    .set({ status: "cancelled" })
    .where(and(eq(salesOrders.sellerId, sellerId), inArray(salesOrders.status, ["pending", "confirmed"])))
    .returning({ id: salesOrders.id });
  return cancelled.length;
}

const issueRemito = (db: Db, id: number) =>
  db.transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (!order.remitoIssuedAt) {
      await tx.update(salesOrders).set({ remitoIssuedAt: new Date() }).where(eq(salesOrders.id, id));
    }
    return getOrder(tx, id);
  });

export function orderRoutes(app: FastifyInstance, db: Db) {
  const view = { config: { can: [["orders", "view"], ["reports", "view"]] } } as const;
  const edit = { config: { can: [["orders", "edit"]] } } as const;

  app.get("/orders", view, () =>
    listOrders(db, or(notInArray(salesOrders.status, ["delivered", "cancelled"]), gte(salesOrders.createdAt, daysAgo(90)))),
  );
  app.post("/orders", edit, (req) => createOrder(db, parse(newOrder, req.body)));
  app.patch("/orders/:id", edit, (req) => updateOrder(db, parse(idParam, req.params).id, parse(orderChanges, req.body)));
  app.post("/orders/:id/status", edit, (req) =>
    setOrderStatus(db, parse(idParam, req.params).id, parse(statusBody, req.body).status, req.user.id),
  );
  app.post("/orders/:id/remito", edit, (req) => issueRemito(db, parse(idParam, req.params).id));
}
