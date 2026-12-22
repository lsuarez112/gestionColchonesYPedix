/*
 * Paso de la bandeja de Pedix (`orders`) a los pedidos del gestor (`sales_orders`).
 *
 * Todas las cuentas de Pedix llegan al mismo webhook. `establishmentId` dice de cuál es cada pedido y el vendedor que
 * la tiene cargada se lo queda. Cada cuenta tiene sus propios productos: se buscan por el vínculo guardado y, si no
 * hay, por SKU igual al código de Pedix. Lo que no se puede resolver queda en la bandeja con el motivo; no se adivina.
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, max } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { orderItems, orders, pedixEvents, pedixProductLinks, products, productVariants, salesOrders, sellers } from "../../db/schema.ts";
import { ApiError, daysAgo, idParam, notFound, padNumber, parse, sku } from "../manager/http.ts";
import { createOrder, type NewOrder } from "../manager/orders.ts";
import { lineVariants } from "../manager/variants.ts";

type InboxOrder = typeof orders.$inferSelect;
type InboxItem = typeof orderItems.$inferSelect;

const PAYMENTS: Record<string, NewOrder["paymentMethod"]> = {
  CASH: "cash_on_delivery",
  MERCADOPAGO: "mercado_pago",
  CARD: "credit_card",
};

/**
 * Presentación elegida, como texto estable. TODO(pedix): la documentación no dice qué forma tiene
 * `selectedPresentation`; se usa su id o su nombre y, si no trae ninguno, el contenido entero.
 */
export function presentationKey(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value !== "object") return String(value).trim();
  if (Object.keys(value).length === 0) return "";
  const { id, name } = value as { id?: unknown; name?: unknown };
  return String(id ?? name ?? JSON.stringify(value));
}

const presentationName = (value: unknown) =>
  String((value as { name?: unknown } | null)?.name ?? (typeof value === "string" ? value : ""));

const itemName = (item: InboxItem) =>
  [item.productName ?? item.productId ?? "Artículo sin nombre", presentationName(item.selectedPresentation)].filter(Boolean).join(" · ");

const linkKey = (productId: string, presentation: string) => JSON.stringify([productId, presentation]);

/** Cada renglón con el artículo (y la variante) del gestor que le toca, o `sku: null` si hay que vincularlo. */
async function matchItems(db: Db, establishmentId: string, items: InboxItem[]) {
  const links = await db.select().from(pedixProductLinks).where(eq(pedixProductLinks.establishmentId, establishmentId));
  const linked = new Map(links.map((l) => [linkKey(l.productId, l.presentation), l]));
  const keyed = items.map((item) => ({
    item,
    productId: item.productId ?? item.productName ?? "",
    presentation: presentationKey(item.selectedPresentation),
  }));
  const codes = [...new Set([...keyed.map((k) => k.productId.trim().toUpperCase()), ...links.map((l) => l.sku)])];
  const variantIds = links.flatMap((l) => l.variantId ?? []);
  const variantPrices = new Map(
    variantIds.length === 0
      ? []
      : (await db.select().from(productVariants).where(inArray(productVariants.id, variantIds))).map((v) => [v.id, v.price]),
  );
  const catalog = new Map(
    codes.length === 0 ? [] : (await db.select().from(products).where(inArray(products.sku, codes))).map((p) => [p.sku, p]),
  );
  return keyed.map((k) => {
    const direct = k.productId.trim().toUpperCase();
    // Con presentación, el mismo código puede ser varios artículos (140 y 160): hace falta vincular cada una.
    const link = linked.get(linkKey(k.productId, k.presentation));
    const found = link?.sku ?? (k.presentation === "" && catalog.has(direct) ? direct : null);
    const variantId = link?.variantId ?? null;
    const listPrice = found === null ? 0 : ((variantId === null ? null : variantPrices.get(variantId)) ?? catalog.get(found)!.price);
    return { ...k, sku: found, variantId, listPrice };
  });
}

const pesos = (n: number) => `$${n.toLocaleString("es-AR")}`;
const round = (n: number) => Math.round(n * 100) / 100;

function optionsText(item: InboxItem): string {
  const groups = (item.selectedOptions ?? []) as { items?: { name?: string; quantity?: number }[] }[];
  return groups
    .flatMap((g) => g.items ?? [])
    .filter((o) => o.name)
    .map((o) => `${o.name}${(o.quantity ?? 1) > 1 ? ` ×${o.quantity}` : ""}`)
    .join(", ");
}

/** Las aclaraciones de un renglón: opciones elegidas ("Con funda"), detalle y observación. */
const detailsOf = (item: InboxItem) => [optionsText(item), item.details, item.observations].filter(Boolean).join("; ").slice(0, 300) || null;

/** Lo que el gestor no tiene dónde guardar (el cupón) queda en la nota del equipo. */
function notesOf(order: InboxOrder): string | null {
  return order.couponDiscount ? `Cupón de Pedix: ${pesos(order.couponDiscount)} de descuento.` : null;
}

/** Arma el pedido del gestor, o dice qué falta para poder crearlo. */
async function prepare(db: Db, order: InboxOrder, items: InboxItem[]) {
  const problems: string[] = [];
  const [seller] = await db
    .select({ id: sellers.id, name: sellers.name, active: sellers.active, adminUrl: sellers.adminUrl })
    .from(sellers)
    .where(eq(sellers.pedixEstablishmentId, order.establishmentId));
  if (!seller) problems.push(`Ningún vendedor tiene la cuenta de Pedix ${order.establishmentId}.`);

  else if (!seller.active) problems.push(`${seller.name} está desactivado.`);

  const matched = await matchItems(db, order.establishmentId, items);
  if (matched.length === 0) problems.push("El pedido no trae artículos.");
  for (const name of new Set(matched.filter((m) => m.sku === null).map((m) => itemName(m.item)))) {
    problems.push(`Falta vincular el artículo "${name}".`);
  }

  // Un artículo (o variante) va una sola vez por pedido: los renglones repetidos se juntan, con el precio promedio.
  const merged = new Map<string, { sku: string; variantId: number | null; quantity: number; amount: number; details: string[] }>();
  for (const { item, sku: code, variantId, listPrice } of matched) {
    const quantity = item.qty ?? 0;
    const price = item.price ?? listPrice;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000 || price < 0) {
      problems.push(`"${itemName(item)}" trae una cantidad o un precio que no se puede usar.`);
    } else if (code !== null) {
      const key = `${code} ${variantId ?? ""}`;
      const line = merged.get(key) ?? { sku: code, variantId, quantity: 0, amount: 0, details: [] };
      const details = detailsOf(item);
      merged.set(key, { ...line, quantity: line.quantity + quantity, amount: line.amount + price * quantity, details: details ? [...line.details, details] : line.details });
    }
  }

  const paymentMethod = PAYMENTS[order.paymentMethod ?? ""];
  if (!paymentMethod) problems.push(`Medio de pago desconocido: ${order.paymentMethod ?? "sin dato"}.`);

  if (seller) {
    // El vendedor cambió de cuenta y los números se repiten: sin esto se confundiría con el pedido viejo.
    const [taken] = await db
      .select({ id: salesOrders.id })
      .from(salesOrders)
      .where(and(eq(salesOrders.sellerId, seller.id), eq(salesOrders.externalRef, order.pedixOrderId)));
    if (taken) problems.push(`${seller.name} ya tiene otro pedido con el número ${order.pedixOrderId} (#${padNumber(taken.id)}).`);
  }

  if (problems.length > 0 || !seller || !paymentMethod) return { seller, matched, problems, input: null };

  const lines = [...merged.values()].map((l) => ({
    sku: l.sku,
    variantId: l.variantId,
    quantity: l.quantity,
    price: round(l.amount / l.quantity),
    details: l.details.join(" · ").slice(0, 300) || null,
  }));
  const isDelivery = order.isDelivery ?? Boolean(order.customerAddress);
  const input: NewOrder = {
    source: "pedix",
    externalRef: order.pedixOrderId,
    // PENDIENTE: confirmar con Pedix la ruta real del pedido en su admin (MIGRATION.md).
    externalUrl: seller.adminUrl ? `${seller.adminUrl.replace(/\/+$/, "")}/pedidos/${encodeURIComponent(order.pedixOrderId)}` : null,
    createdAt: order.createdAtPedix ?? order.createdAt,
    sellerId: seller.id,
    customerName: order.customerName?.trim().slice(0, 120) || "Sin nombre",
    customerPhone: order.customerPhone?.trim().slice(0, 40) ?? "",
    customerAddress: isDelivery ? order.customerAddress?.trim().slice(0, 300) || null : null,
    deliveryMethod: isDelivery ? "delivery" : "pickup",
    paymentMethod,
    deliveryNote: order.observations?.trim().slice(0, 1000) || null,
    // El envío entra como un renglón más: así el total coincide con el que vio el cliente.
    shippingCost: isDelivery ? (order.deliveryCost ?? 0) : 0,
    externalTotal: order.finalAmount ?? null,
    notes: notesOf(order),
    items: lines,
  };
  return { seller, matched, problems, input };
}

const itemsOf = (db: Db, orderId: number) =>
  db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.position));

export type Importacion =
  /** `existing`: ya estaba en el gestor de antes. */
  | { status: "imported" | "existing"; number: string; seller: string }
  | { status: "unresolved"; problems: string[] }
  | { status: "dismissed" };

/** Pasa un pedido de la bandeja al gestor, una sola vez. */
export const importOrder = (db: Db, id: number) =>
  db.transaction(async (tx): Promise<Importacion> => {
    // Dos entregas simultáneas: la segunda espera acá y encuentra el pedido ya creado.
    const [order] = await tx.select().from(orders).where(eq(orders.id, id)).for("update");
    if (!order) throw notFound("ese pedido de Pedix");
    if (order.salesOrderId !== null) {
      const [existing] = await tx
        .select({ seller: sellers.name })
        .from(salesOrders)
        .innerJoin(sellers, eq(sellers.id, salesOrders.sellerId))
        .where(eq(salesOrders.id, order.salesOrderId));
      return { status: "existing", number: `#${padNumber(order.salesOrderId)}`, seller: existing!.seller };
    }
    if (order.dismissedAt !== null) return { status: "dismissed" };

    const { input, seller, problems } = await prepare(tx, order, await itemsOf(tx, id));
    if (!input) return { status: "unresolved", problems };
    const created = await createOrder(tx, input);
    await tx.update(orders).set({ salesOrderId: created.id }).where(eq(orders.id, id));
    return { status: "imported", number: created.number, seller: seller!.name };
  });

const unresolved = and(isNull(orders.salesOrderId), isNull(orders.dismissedAt));

/** Reintenta lo que quedó por resolver, de una cuenta o de todas. Se llama al vincular una cuenta o un artículo. */
export async function importPending(db: Db, establishmentId?: string) {
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(unresolved, establishmentId === undefined ? undefined : eq(orders.establishmentId, establishmentId)))
    .orderBy(asc(orders.id));
  let imported = 0;
  for (const { id } of rows) if ((await importOrder(db, id)).status === "imported") imported++;
  return imported;
}

const productRef = z.object({ productId: z.string().min(1).max(300), presentation: z.string().max(2000).default("") });
const resolveBody = z.object({
  links: z.array(productRef.extend({ sku, variantId: z.number().int().positive().nullish() })).max(200).default([]),
});
const unlinkBody = productRef.extend({ establishmentId: z.string().min(1).max(200) });

/** /api/pedix: lo que llegó por el webhook y todavía no es un pedido del gestor. */
export function pedixInboxRoutes(app: FastifyInstance, db: Db) {
  const view = { config: { can: [["orders", "view"]] } } as const;
  const edit = { config: { can: [["orders", "edit"]] } } as const;

  // La app abierta la consulta cada pocos segundos para avisar de los nuevos: sin log, y solo dos números.
  app.get("/orders/latest", { ...view, logLevel: "warn" }, async () => {
    const [order] = await db.select({ id: max(salesOrders.id) }).from(salesOrders);
    const [inbox] = await db.select({ id: max(orders.id) }).from(orders).where(unresolved);
    return { order: order?.id ?? 0, inbox: inbox?.id ?? 0 };
  });

  app.get("/pedix/inbox", view, async () => {
    const rows = await db.select().from(orders).where(unresolved).orderBy(desc(orders.createdAt)).limit(100);
    const pending = [];
    for (const order of rows) {
      const { seller, matched, problems } = await prepare(db, order, await itemsOf(db, order.id));
      pending.push({
        id: order.id,
        pedixOrderId: order.pedixOrderId,
        establishmentId: order.establishmentId,
        sellerId: seller?.id ?? null,
        customerName: order.customerName,
        total: order.finalAmount ?? order.totalAmount,
        createdAt: order.createdAtPedix ?? order.createdAt,
        problems,
        items: matched.map((m) => ({
          productId: m.productId,
          presentation: m.presentation,
          name: itemName(m.item),
          quantity: m.item.qty,
          sku: m.sku,
          variantId: m.variantId,
        })),
      });
    }
    // Pushes que ni siquiera se pudieron leer: el contenido original sigue en `pedix_events`.
    const unreadable = await db
      .select({ id: pedixEvents.id, receivedAt: pedixEvents.receivedAt, error: pedixEvents.error })
      .from(pedixEvents)
      .where(and(eq(pedixEvents.status, "failed"), gte(pedixEvents.receivedAt, daysAgo(7))))
      .orderBy(desc(pedixEvents.receivedAt))
      .limit(50);
    return { orders: pending, unreadable };
  });

  app.post("/pedix/inbox/:id/import", edit, async (req) => {
    const { id } = parse(idParam, req.params);
    const { links } = parse(resolveBody, req.body ?? {});
    const [order] = await db.select().from(orders).where(eq(orders.id, id));
    if (!order) throw notFound("ese pedido de Pedix");
    if (links.length > 0) {
      const matched = await matchItems(db, order.establishmentId, await itemsOf(db, id));
      await db.transaction(async (tx) => {
        await lineVariants(tx, links);
        for (const link of links) {
          const own = matched.find((m) => m.productId === link.productId && m.presentation === link.presentation);
          if (!own) throw notFound("ese artículo en el pedido de Pedix");
          const row = { ...link, variantId: link.variantId ?? null, establishmentId: order.establishmentId, name: itemName(own.item) };
          await tx
            .insert(pedixProductLinks)
            .values(row)
            .onConflictDoUpdate({
              target: [pedixProductLinks.establishmentId, pedixProductLinks.productId, pedixProductLinks.presentation],
              set: { sku: row.sku, variantId: row.variantId, name: row.name },
            });
        }
      });
    }
    const result = await importOrder(db, id);
    // El mismo artículo pudo estar frenando otros pedidos de la cuenta.
    if (links.length > 0) await importPending(db, order.establishmentId);
    if (result.status === "unresolved") throw new ApiError(409, "unresolved", result.problems.join(" "));
    if (result.status === "dismissed") throw new ApiError(409, "dismissed", "Ese pedido ya se había descartado.");
    return result;
  });

  app.post("/pedix/inbox/:id/dismiss", edit, async (req, reply) => {
    const { id } = parse(idParam, req.params);
    const dismissed = await db
      .update(orders)
      .set({ dismissedAt: new Date() })
      .where(and(eq(orders.id, id), unresolved))
      .returning({ id: orders.id });
    if (dismissed.length === 0) throw new ApiError(409, "already_resolved", "Ese pedido ya está en el gestor o ya se descartó.");
    return reply.code(204).send();
  });

  app.get("/pedix/links", view, () =>
    db
      .select({
        establishmentId: pedixProductLinks.establishmentId,
        productId: pedixProductLinks.productId,
        presentation: pedixProductLinks.presentation,
        name: pedixProductLinks.name,
        sku: pedixProductLinks.sku,
        variantId: pedixProductLinks.variantId,
        sellerId: sellers.id,
      })
      .from(pedixProductLinks)
      .leftJoin(sellers, and(isNotNull(sellers.pedixEstablishmentId), eq(sellers.pedixEstablishmentId, pedixProductLinks.establishmentId)))
      .orderBy(asc(pedixProductLinks.name), asc(pedixProductLinks.presentation)),
  );

  /** Los pedidos ya creados no cambian; los próximos vuelven a pedir el vínculo. */
  app.post("/pedix/links/remove", edit, async (req, reply) => {
    const link = parse(unlinkBody, req.body);
    await db
      .delete(pedixProductLinks)
      .where(
        and(
          eq(pedixProductLinks.establishmentId, link.establishmentId),
          eq(pedixProductLinks.productId, link.productId),
          eq(pedixProductLinks.presentation, link.presentation),
        ),
      );
    return reply.code(204).send();
  });
}
