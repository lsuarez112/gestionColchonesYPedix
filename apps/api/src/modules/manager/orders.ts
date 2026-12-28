import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, notInArray, or, type SQL } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { orders, salesOrderItems, salesOrders, sellers, sellerStores, stores } from "../../db/schema.ts";
import { afterQuery, ApiError, daysAgo, idParam, invalid, lines, name, notFound, optionalText, padNumber, parse, price, slugId } from "./http.ts";
import { applyMovements, lockProducts, negative, stockLevels, sumLines, type Line } from "./stock.ts";
import { lineVariants } from "./variants.ts";
import { assertCan, inScope, scopeWhere, sellerScope, type Scope } from "./permissions.ts";

const STATUSES = ["pending", "confirmed", "dispatched", "delivered", "cancelled"] as const;
type Status = (typeof STATUSES)[number];
/** La mercadería ya salió de la tienda. */
const isOut = (status: Status) => status === "dispatched" || status === "delivered";

const fields = z.object({
  storeId: slugId.optional(),
  customerName: name,
  customerPhone: z.string().trim().max(40),
  /** Se guarda sin puntos; vacío es que no lo dio. */
  customerDni: z
    .string()
    .transform((v) => v.replace(/[.\s]/g, "") || null)
    .pipe(z.string().regex(/^\d{7,8}$/, "Son 7 u 8 números.").nullable())
    .nullish(),
  customerEmail: optionalText(254).pipe(z.email().nullish()),
  customerAddress: optionalText(300),
  deliveryMethod: z.enum(["delivery", "pickup"]),
  paymentMethod: z.enum(["bank_transfer", "mercado_pago", "credit_card", "cash_on_delivery", "other"]),
  deliveryDate: z.iso.date().nullish(),
  deliverySlot: optionalText(60),
  notes: optionalText(2000),
  deliveryNote: optionalText(1000),
  shippingCost: price.optional(),
  /** Envío sin cargo: el costo queda en 0. */
  shippingFree: z.boolean().optional(),
  /** Sin precio se toma el del artículo. `variantId`: la versión elegida; sale de su propio stock. `details`: aclaraciones. */
  items: lines({ price: price.optional(), variantId: z.number().int().positive().nullish(), details: optionalText(300), bonus: z.boolean().optional() }, 1, true),
});
/** `sellerId` va siempre: null es "sin vendedor", no un olvido. */
const newOrder = fields.extend({ requestId: z.uuid(), sellerId: slugId.nullable() });
const orderChanges = fields
  .extend({
    sellerId: slugId.nullable(),
    claimedBy: z.uuid().nullable(),
    /** Los renglones que tenía el pedido al abrirlo: si ya no son esos, otro lo cambió y no se pisa. */
    itemsBefore: z
      .array(z.object({ sku: z.string(), variantId: z.number().nullish(), quantity: z.number(), price: z.number(), bonus: z.boolean().optional(), details: z.string().nullish() }))
      .max(200),
  })
  .partial();
type LineRead = NonNullable<z.output<typeof orderChanges>["itemsBefore"]>[number];
const fingerprint = (rows: LineRead[]) =>
  JSON.stringify(rows.map((i) => [i.sku, i.variantId ?? null, i.quantity, i.price, i.bonus ?? false, i.details ?? null]));
/** Bonificado y con costo no van juntos: lo bonificado deja el costo en 0, y cobrar el envío le saca la bonificación. */
const shippingRule = <T extends { shippingCost?: number; shippingFree?: boolean }>(input: T): T =>
  input.shippingFree ? { ...input, shippingCost: 0 } : input.shippingCost ? { ...input, shippingFree: false } : input;
const statusBody = z.object({ status: z.enum(STATUSES) });

/** Lo que informa Pedix y se vuelve a copiar con cada cambio que manda. */
export type ExternalState = Pick<
  typeof salesOrders.$inferSelect,
  "externalTotal" | "externalPaymentMethod" | "externalPaymentStatus" | "externalPaid"
>;

/** Un pedido nuevo, cargado a mano (`requestId`) o llegado de Pedix (`source` + `externalRef`). */
export type NewOrder = Omit<z.output<typeof newOrder>, "requestId"> & { createdAt?: Date } & (
    | { requestId: string }
    | ({ source: "pedix"; externalRef: string; externalUrl?: string | null; adjustment?: number } & Partial<ExternalState>)
  );

async function listOrders(db: Db, where: SQL | undefined) {
  const rows = await db.select().from(salesOrders).where(where).orderBy(desc(salesOrders.createdAt), desc(salesOrders.id));
  const itemRows = await db
    .select({ item: salesOrderItems })
    .from(salesOrderItems)
    .innerJoin(salesOrders, eq(salesOrders.id, salesOrderItems.orderId))
    .where(where)
    .orderBy(asc(salesOrderItems.line));
  const itemsOf = Map.groupBy(itemRows, (r) => r.item.orderId);
  return rows.map(({ requestId: _r, remitoIssuedAt, ...order }) => {
    const items = (itemsOf.get(order.id) ?? []).map(({ item: { orderId: _o, line: _l, ...item } }) => item);
    return {
      ...order,
      number: `#${padNumber(order.id)}`,
      items,
      // El envío va como un renglón más del total, igual que los descuentos y recargos de Pedix; lo bonificado no se cobra.
      total: Math.round((items.reduce((sum, i) => sum + (i.bonus ? 0 : i.price * i.quantity), 0) + order.shippingCost + order.adjustment) * 100) / 100,
      stockOut: isOut(order.status),
      remito: remitoIssuedAt && { number: `REM-${padNumber(order.id)}`, issuedAt: remitoIssuedAt },
    };
  });
}

const getOrder = async (db: Db, id: number) => (await listOrders(db, eq(salesOrders.id, id)))[0]!;

/** `scope`: el vendedor de quien lo pide. Un pedido de otro responde igual que uno que no existe. */
async function lockOrder(tx: Db, id: number, scope: Scope) {
  const [order] = await tx.select().from(salesOrders).where(eq(salesOrders.id, id)).for("no key update");
  if (!order || !inScope(scope, order.sellerId)) throw notFound("ese pedido");
  return order;
}

/** La primera tienda del vendedor que cubre todo con lo disponible; si ninguna, la preferida. Sin vendedor, entre todas. */
async function chooseStore(tx: Db, sellerId: string | null, items: Line[]) {
  const assigned = sellerId === null
    ? await tx.select({ id: stores.id, active: stores.active }).from(stores).where(eq(stores.active, true)).orderBy(asc(stores.name))
    : await tx
        .select({ id: stores.id, active: stores.active })
        .from(sellerStores)
        .innerJoin(stores, eq(stores.id, sellerStores.storeId))
        .where(eq(sellerStores.sellerId, sellerId))
        .orderBy(asc(sellerStores.position));
  const open = assigned.filter((s) => s.active);
  const levels = await stockLevels(tx, items.map((i) => i.sku));
  const chosen =
    open.find((s) => sumLines(items).every((i) => levels(i, s.id).available >= i.quantity)) ?? open[0] ?? assigned[0];
  if (!chosen) throw invalid(sellerId === null ? "No hay ninguna tienda activa." : "No existe ese vendedor.");
  return chosen.id;
}

/** El vendedor al que se le asigna un pedido. "share": si lo están desactivando, espera y lo encuentra ya desactivado. */
async function lockSeller(tx: Db, id: string) {
  const [seller] = await tx.select({ name: sellers.name, active: sellers.active }).from(sellers).where(eq(sellers.id, id)).for("share");
  if (!seller) throw invalid("No existe ese vendedor.");
  return seller;
}
const sellerInactive = (name: string) => new ApiError(409, "seller_inactive", `${name} está desactivado y no recibe pedidos nuevos.`);

/** Crea el pedido y reserva su stock. Repetir `requestId` o `externalRef` devuelve el que ya existe. */
export const createOrder = (db: Db, { items, ...body }: NewOrder) =>
  db.transaction(async (tx) => {
    const input = shippingRule(body);
    // Bloquear primero: un reintento simultáneo espera acá y después encuentra el pedido creado.
    const catalog = await lockProducts(tx, items.map((i) => i.sku));
    const same =
      "requestId" in input ? eq(salesOrders.requestId, input.requestId)
      // Sin vendedor no se sabe de qué cuenta es ese número, que puede repetirse: ahí evita el duplicado la bandeja (importOrder).
      : input.sellerId === null ? undefined
      : and(eq(salesOrders.sellerId, input.sellerId), eq(salesOrders.externalRef, input.externalRef));
    const [existing] = same ? await tx.select({ id: salesOrders.id }).from(salesOrders).where(same) : [];
    if (existing) return getOrder(tx, existing.id);

    if (input.sellerId !== null) {
      const seller = await lockSeller(tx, input.sellerId);
      if (!seller.active) throw sellerInactive(seller.name);
    }

    const variants = await lineVariants(tx, items);
    const storeId = input.storeId ?? (await chooseStore(tx, input.sellerId, items));
    const [order] = await tx
      .insert(salesOrders)
      .values({ ...input, storeId })
      .returning({ id: salesOrders.id });
    await tx.insert(salesOrderItems).values(
      items.map((i, n) => {
        const product = catalog.get(i.sku)!;
        const variant = i.variantId == null ? "" : variants.get(i.variantId)!.name;
        const listPrice = (i.variantId == null ? null : variants.get(i.variantId)!.price) ?? product.price;
        return { ...i, orderId: order!.id, line: n + 1, name: product.name, variant, price: i.price ?? listPrice };
      }),
    );
    return getOrder(tx, order!.id);
  });

const updateOrder = (db: Db, id: number, { items, itemsBefore, ...patch }: z.output<typeof orderChanges>, scope: Scope) =>
  db.transaction(async (tx) => {
    const changes = shippingRule(patch);
    // El vendedor primero, igual que al desactivarlo: en otro orden se trabarían entre sí.
    const seller = changes.sellerId ? await lockSeller(tx, changes.sellerId) : undefined;
    const order = await lockOrder(tx, id, scope);
    if (changes.sellerId !== undefined && changes.sellerId !== order.sellerId && order.status === "cancelled") {
      throw new ApiError(409, "order_closed", "El pedido está cancelado: no se puede cambiar el vendedor.");
    }
    if (seller && changes.sellerId !== order.sellerId) {
      if (!seller.active) throw sellerInactive(seller.name);
      if (order.externalRef !== null) {
        // Los números de Pedix se repiten entre cuentas: cada vendedor tiene uno solo con cada número.
        const [taken] = await tx
          .select({ id: salesOrders.id })
          .from(salesOrders)
          .where(and(eq(salesOrders.sellerId, changes.sellerId!), eq(salesOrders.externalRef, order.externalRef)));
        if (taken) throw new ApiError(409, "external_ref_taken", `${seller.name} ya tiene el pedido de Pedix ${order.externalRef} (#${padNumber(taken.id)}).`);
      }
    }
    if ((items || changes.storeId) && (isOut(order.status) || order.status === "cancelled")) {
      throw new ApiError(409, "order_closed", "La mercadería ya salió o el pedido está cancelado: no se pueden cambiar los artículos ni la tienda.");
    }
    // `sellerId` a su mismo valor: un cuerpo sin cambios no es un error.
    await tx.update(salesOrders).set({ sellerId: order.sellerId, ...changes }).where(eq(salesOrders.id, id));
    if (items) {
      const catalog = await lockProducts(tx, items.map((i) => i.sku));
      const variants = await lineVariants(tx, items);
      const before = (await tx.delete(salesOrderItems).where(eq(salesOrderItems.orderId, id)).returning()).sort((a, b) => a.line - b.line);
      if (itemsBefore && fingerprint(itemsBefore) !== fingerprint(before)) {
        throw new ApiError(409, "order_changed", "Otra persona cambió los artículos de este pedido mientras lo editabas. Volvé a abrirlo para ver cómo quedó.");
      }
      // Cada renglón que ya estaba se usa una sola vez: el mismo artículo puede repetirse.
      const pending = [...before];
      await tx.insert(salesOrderItems).values(
        items.map((i, n) => {
          const variantId = i.variantId ?? null;
          // Lo que ya estaba en el pedido conserva el nombre, la variante y el precio con que se vendió.
          const at = pending.findIndex((b) => b.sku === i.sku && b.variantId === variantId);
          const same = at < 0 ? undefined : pending.splice(at, 1)[0];
          const chosen = variantId === null ? undefined : variants.get(variantId)!;
          const name = same?.name ?? catalog.get(i.sku)!.name;
          const variant = same?.variant ?? chosen?.name ?? "";
          const listPrice = same?.price ?? chosen?.price ?? catalog.get(i.sku)!.price;
          const details = i.details === undefined ? (same?.details ?? null) : i.details;
          return { ...i, variantId, orderId: id, line: n + 1, name, variant, details, bonus: i.bonus ?? same?.bonus ?? false, price: i.price ?? listPrice };
        }),
      );
    }
    return getOrder(tx, id);
  });

export const setOrderStatus = (db: Db, id: number, status: Status, userId: string, scope: Scope = null) =>
  db.transaction(async (tx) => {
    const order = await lockOrder(tx, id, scope);
    if (order.status !== status) {
      // "cancelled" es el último de la lista: se llega desde cualquiera y no se sale.
      if (STATUSES.indexOf(status) < STATUSES.indexOf(order.status)) {
        throw new ApiError(409, "invalid_transition", "El pedido ya avanzó y no puede volver a ese estado.");
      }
      if (isOut(status) !== isOut(order.status)) {
        const lines = await tx
          .select({ sku: salesOrderItems.sku, variantId: salesOrderItems.variantId, quantity: salesOrderItems.quantity })
          .from(salesOrderItems)
          .where(eq(salesOrderItems.orderId, id));
        await applyMovements(tx, order.storeId, isOut(status) ? negative(lines) : lines, { userId, orderId: id });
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

/** Al vincular una cuenta de Pedix, los pedidos que ya habían entrado sin vendedor pasan a ser suyos. */
export const adoptOrders = (db: Db, sellerId: string, establishmentId: string) =>
  db
    .update(salesOrders)
    .set({ sellerId })
    .where(
      and(
        isNull(salesOrders.sellerId),
        inArray(salesOrders.id, db.select({ id: orders.salesOrderId }).from(orders).where(and(eq(orders.establishmentId, establishmentId), isNotNull(orders.salesOrderId)))),
        // El vendedor pudo tener otra cuenta con ese mismo número: ese queda como está.
        notInArray(
          salesOrders.externalRef,
          db.select({ ref: salesOrders.externalRef }).from(salesOrders).where(and(eq(salesOrders.sellerId, sellerId), isNotNull(salesOrders.externalRef))),
        ),
      ),
    );

const issueRemito = (db: Db, id: number, scope: Scope) =>
  db.transaction(async (tx) => {
    const order = await lockOrder(tx, id, scope);
    if (!order.remitoIssuedAt) {
      await tx.update(salesOrders).set({ remitoIssuedAt: new Date() }).where(eq(salesOrders.id, id));
    }
    return getOrder(tx, id);
  });

export function orderRoutes(app: FastifyInstance, db: Db) {
  const view = { config: { can: [["orders", "view"], ["reports", "view"]] } } as const;
  const edit = { config: { can: [["orders", "edit"]] } } as const;

  /** A quien tiene un vendedor asignado no le sirve cargar ni pasar pedidos a otro. */
  const assertOwn = (scope: Scope, sellerId: string | null | undefined) => {
    if (sellerId !== undefined && !inScope(scope, sellerId)) throw new ApiError(403, "forbidden", "Tu usuario trabaja con un solo vendedor.");
  };

  // `after`: solo los que entraron después de ese, para sumar los nuevos sin releer toda la lista.
  app.get("/orders", view, (req) => {
    const { after } = parse(afterQuery, req.query);
    const scope = sellerScope(req.user);
    return listOrders(
      db,
      and(
        or(notInArray(salesOrders.status, ["delivered", "cancelled"]), gte(salesOrders.createdAt, daysAgo(90))),
        scopeWhere(scope, salesOrders.sellerId),
        after === undefined ? undefined : gt(salesOrders.id, after),
      ),
    );
  });
  app.post("/orders", edit, (req) => {
    const input = parse(newOrder, req.body);
    assertOwn(sellerScope(req.user), input.sellerId);
    return createOrder(db, input);
  });
  app.patch("/orders/:id", edit, (req) => {
    const scope = sellerScope(req.user);
    const changes = parse(orderChanges, req.body);
    assertOwn(scope, changes.sellerId);
    return updateOrder(db, parse(idParam, req.params).id, changes, scope);
  });
  // Cancelar es un permiso aparte de mover el pedido por sus pasos.
  app.post("/orders/:id/status", (req) => {
    const { status } = parse(statusBody, req.body);
    assertCan(req.user, status === "cancelled" ? ["cancel", "edit"] : ["fulfillment", "edit"]);
    return setOrderStatus(db, parse(idParam, req.params).id, status, req.user.id, sellerScope(req.user));
  });
  app.post("/orders/:id/remito", { config: { can: [["fulfillment", "edit"]] } }, (req) =>
    issueRemito(db, parse(idParam, req.params).id, sellerScope(req.user)),
  );
}
