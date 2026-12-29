/*
 * Paso de la bandeja de Pedix (`orders`) a los pedidos del gestor (`sales_orders`).
 *
 * Todas las cuentas de Pedix llegan al mismo webhook. `establishmentId` dice de cuál es cada pedido y el vendedor que
 * la tiene cargada se lo queda; si no la tiene nadie, el pedido entra sin vendedor. Cada cuenta tiene sus propios productos: se buscan por el vínculo guardado y, si no
 * hay, por el SKU de Pedix. Lo que no se puede resolver queda en la bandeja con el motivo; no se adivina.
 */
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, max, ne, notInArray, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { orderItems, orders, pedixEvents, pedixProductLinks, products, productVariants, salesOrders, sellers, stores } from "../../db/schema.ts";
import { afterQuery, ApiError, daysAgo, idParam, notFound, padNumber, parse, sku } from "../manager/http.ts";
import { createOrder, type ExternalState, type NewOrder } from "../manager/orders.ts";
import { scopeWhere, sellerScope } from "../manager/permissions.ts";
import { lineVariants } from "../manager/variants.ts";
import { customFieldLines } from "./customFields.ts";
import { pedixMessagesRoutes } from "./messages.ts";
import { leerImporte, TEST_ACCOUNT, TEST_PREFIX } from "./types.ts";

type InboxOrder = typeof orders.$inferSelect;
type InboxItem = typeof orderItems.$inferSelect;

/** Los demás (Ualá, Zenrise, uno propio de la tienda) entran como "other", con el nombre que les da Pedix al lado. */
const PAYMENTS: Record<string, NewOrder["paymentMethod"]> = {
  CASH: "cash_on_delivery",
  TRANSFER: "bank_transfer",
  CARD: "credit_card",
  MERCADOPAGO: "mercado_pago",
  MERCADOPAGO_LINK: "mercado_pago",
};

/** Una presentación u opción elegida, ya leída. */
type Choice = { id: string; name: string; sku: string | null; price: number | null; quantity: number; readable: boolean };

const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []) as Record<string, unknown>[];
const filled = (v: unknown) => v !== undefined && v !== null && v !== "";
const code = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim().toUpperCase() : "") || null;

/** El precio con descuento es el que se cobra; en 0 o vacío, no hay descuento. */
const charged = (price: number | null, discount: number | null) => (discount ? discount : price);

const choicesOf = (group: unknown): Choice[] =>
  list((group as { items?: unknown } | null)?.items).map((o) => {
    const price = leerImporte(o.price);
    const discount = leerImporte(o.priceDiscount);
    const quantity = filled(o.quantity) ? leerImporte(o.quantity) : 1;
    return {
      id: String(o.id ?? o.name ?? ""),
      name: String(o.name ?? ""),
      sku: code(o.sku),
      price: charged(price, discount),
      quantity: quantity ?? 0,
      readable: !(filled(o.price) && price === null) && !(filled(o.priceDiscount) && discount === null) && quantity !== null && Number.isInteger(quantity) && quantity >= 0,
    };
  });

/** Presentación elegida, como texto estable: sus ids. Sin `items`, su id, su nombre o, si no trae ninguno, el contenido entero. */
export function presentationKey(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value !== "object") return String(value).trim();
  if (Array.isArray((value as { items?: unknown }).items)) return choicesOf(value).map((c) => c.id).join("+");
  if (Object.keys(value).length === 0) return "";
  const { id, name } = value as { id?: unknown; name?: unknown };
  return String(id ?? name ?? JSON.stringify(value));
}

const presentationName = (value: unknown) =>
  choicesOf(value).map((c) => c.name).filter(Boolean).join(", ") || String((value as { name?: unknown } | null)?.name ?? (typeof value === "string" ? value : ""));

const itemName = (item: InboxItem) =>
  [item.productName ?? item.productId ?? "Artículo sin nombre", presentationName(item.selectedPresentation)].filter(Boolean).join(" · ");

const linkKey = (productId: string, presentation: string) => JSON.stringify([productId, presentation]);
/** Con qué se identifica un renglón al vincularlo. */
const refOf = (item: InboxItem) => ({ productId: item.productId ?? item.productName ?? "", presentation: presentationKey(item.selectedPresentation) });

/** Cada renglón con el artículo (y la variante) del gestor que le toca, o `sku: null` si hay que vincularlo. */
async function matchItems(db: Db, establishmentId: string, items: InboxItem[]) {
  const links = await db.select().from(pedixProductLinks).where(eq(pedixProductLinks.establishmentId, establishmentId));
  const linked = new Map(links.map((l) => [linkKey(l.productId, l.presentation), l]));
  const keyed = items.map((item) => {
    const { productId, presentation } = refOf(item);
    const chosen = choicesOf(item.selectedPresentation);
    return {
      item,
      productId,
      presentation,
      chosen,
      options: list(item.selectedOptions).flatMap(choicesOf),
      // Con presentación, el código del producto puede ser varios artículos (140 y 160): solo vale el de la presentación.
      skus: presentation === "" ? [code(item.sku), code(item.productId ?? item.productName)] : chosen.length === 1 ? [chosen[0]!.sku] : [],
    };
  });
  const codes = [...new Set([...keyed.flatMap((k) => [...k.skus, ...k.options.map((o) => o.sku)]), ...links.map((l) => l.sku)])].filter((c) => c !== null);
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
    const link = linked.get(linkKey(k.productId, k.presentation));
    const found = link?.sku ?? k.skus.find((s) => s !== null && catalog.has(s)) ?? null;
    const variantId = link?.variantId ?? null;
    const listPrice = found === null ? 0 : ((variantId === null ? null : variantPrices.get(variantId)) ?? catalog.get(found)!.price);
    // Una opción que es un artículo del gestor (una funda) va en su propio renglón y baja su stock; las demás se suman al precio.
    const isProduct = (o: Choice) => o.sku !== null && catalog.has(o.sku);
    return {
      ...k,
      sku: found,
      variantId,
      listPrice,
      extras: k.options.filter(isProduct).map((o) => ({ ...o, sku: o.sku!, price: o.price ?? catalog.get(o.sku!)!.price })),
      options: k.options.filter((o) => !isProduct(o)),
    };
  });
}

const pesos = (n: number) => `$${n.toLocaleString("es-AR")}`;
const round = (n: number) => Math.round(n * 100) / 100;

const optionsText = (options: Choice[]) =>
  options.filter((o) => o.name).map((o) => `${o.name}${o.quantity > 1 ? ` ×${o.quantity}` : ""}`).join(", ");

/** Las aclaraciones de un renglón: opciones elegidas ("Con funda"), detalle y observación. */
const detailsOf = (item: InboxItem, options: Choice[]) => [optionsText(options), item.details, item.observations].filter(Boolean).join("; ").slice(0, 300) || null;

/**
 * De dónde sale la diferencia entre la suma y lo que Pedix cobra, para la nota del equipo. Los recargos no vienen en un
 * campo: son lo que sobra. Si en cambio falta, algo no se leyó como Pedix lo calcula, y se dice.
 */
function notesOf(order: InboxOrder, adjustment: number): string | null {
  const raw = order.raw as { coupon?: { code?: unknown } | null; promotionDiscount?: unknown; paymentMethodDiscount?: unknown };
  const coupon = order.couponDiscount ?? 0;
  const promotion = leerImporte(raw.promotionDiscount) ?? 0;
  const payment = leerImporte(raw.paymentMethodDiscount) ?? 0;
  const rest = order.finalAmount === null ? 0 : round(adjustment + coupon + promotion + payment);
  const couponCode = typeof raw.coupon?.code === "string" ? ` ${raw.coupon.code.slice(0, 60)}` : "";
  const parts = [
    coupon > 0 && `cupón${couponCode} -${pesos(coupon)}`,
    promotion > 0 && `promoción -${pesos(promotion)}`,
    payment > 0 && `descuento por medio de pago -${pesos(payment)}`,
    rest >= 1 && `recargos ${pesos(rest)}`,
    rest <= -1 && `${pesos(-rest)} menos sin explicar, conviene revisarlo`,
  ].filter(Boolean);
  return parts.length ? `En Pedix: ${parts.join(", ")}.` : null;
}

/** Lo que ya se cobró por Pedix. Solo PAID es pagado: MERCADOPAGO es apenas el medio elegido. */
const paidOf = (order: InboxOrder) =>
  order.paymentStatus === "PAID" ? (order.finalAmount ?? order.paidAmount ?? 0) : order.paymentStatus === "PARTIAL" ? (order.paidAmount ?? 0) : 0;

const externalState = (order: InboxOrder): ExternalState => ({
  externalTotal: order.finalAmount,
  externalPaymentMethod: order.paymentMethod?.trim().slice(0, 100) || null,
  externalPaymentStatus: order.paymentStatus,
  externalPaid: paidOf(order),
});

/** Pedix mandó el dato, pero no se pudo leer: no es lo mismo que si faltara. */
const unread = (parsed: unknown, raw: unknown) => parsed === null && filled(raw);

/** Arma el pedido del gestor, o dice qué falta para poder crearlo. */
async function prepare(db: Db, order: InboxOrder, items: InboxItem[]) {
  const problems: string[] = [];
  const [seller] = await db
    .select({ id: sellers.id, name: sellers.name, active: sellers.active, adminUrl: sellers.adminUrl })
    .from(sellers)
    .where(eq(sellers.pedixEstablishmentId, order.establishmentId));
  if (!seller) {
    const [store] = await db.select({ id: stores.id }).from(stores).where(eq(stores.active, true)).limit(1);
    if (!store) problems.push("No hay ninguna tienda activa de donde sacar la mercadería.");
  } else if (!seller.active) problems.push(`${seller.name} está desactivado.`);

  const matched = await matchItems(db, order.establishmentId, items);
  if (matched.length === 0) problems.push("El pedido no trae artículos.");
  for (const name of new Set(matched.filter((m) => m.sku === null).map((m) => itemName(m.item)))) {
    problems.push(`Falta vincular el artículo "${name}".`);
  }

  const raw = order.raw as { deliveryCost?: unknown; cartItems?: unknown; customFields?: unknown };
  if (order.isDelivery !== false && (unread(order.deliveryCost, raw.deliveryCost) || (order.deliveryCost ?? 0) < 0)) {
    problems.push("El costo de envío no se puede leer.");
  }
  const rawItem = (item: InboxItem) => (Array.isArray(raw.cartItems) ? (raw.cartItems[item.position] as { price?: unknown; priceDiscount?: unknown } | null) : null);

  // Un artículo (o variante) va una sola vez por pedido: los renglones repetidos se juntan, con el precio promedio.
  const merged = new Map<string, { sku: string; variantId: number | null; quantity: number; amount: number; details: string[] }>();
  const addLine = (sku: string, variantId: number | null, quantity: number, amount: number, details: string | null) => {
    const key = `${sku} ${variantId ?? ""}`;
    const line = merged.get(key) ?? { sku, variantId, quantity: 0, amount: 0, details: [] };
    merged.set(key, { ...line, quantity: line.quantity + quantity, amount: line.amount + amount, details: details ? [...line.details, details] : line.details });
  };
  for (const { item, sku, variantId, listPrice, chosen, options, extras } of matched) {
    const quantity = item.qty ?? 0;
    const own = charged(item.price, item.priceDiscount);
    // Con presentación, el precio es el de ella y no se suma el del producto.
    const priced = chosen.filter((c) => c.price !== null);
    const price = priced.length ? priced.reduce((sum, c) => sum + c.price!, 0) : (own ?? listPrice);
    // La cantidad de una opción ya es la total del renglón.
    const amount = price * quantity + options.reduce((sum, o) => sum + (o.price ?? 0) * o.quantity, 0);
    const fromPedix = rawItem(item);
    const readable =
      !unread(item.price, fromPedix?.price) && !unread(item.priceDiscount, fromPedix?.priceDiscount) && [...chosen, ...options, ...extras].every((c) => c.readable);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000 || price < 0 || amount < 0 || extras.some((o) => o.price < 0 || o.quantity > 100_000) || !readable) {
      problems.push(`"${itemName(item)}" trae una cantidad o un precio que no se puede usar.`);
    } else if (sku !== null) {
      addLine(sku, variantId, quantity, amount, detailsOf(item, options));
      for (const o of extras) if (o.quantity > 0) addLine(o.sku, null, o.quantity, o.price * o.quantity, `Para ${itemName(item)}`.slice(0, 300));
    }
  }

  if (seller) {
    // El vendedor cambió de cuenta y los números se repiten: sin esto se confundiría con el pedido viejo.
    const [taken] = await db
      .select({ id: salesOrders.id })
      .from(salesOrders)
      .where(and(eq(salesOrders.sellerId, seller.id), eq(salesOrders.externalRef, order.pedixOrderId)));
    if (taken) problems.push(`${seller.name} ya tiene otro pedido con el número ${order.pedixOrderId} (#${padNumber(taken.id)}).`);
  }

  if (problems.length > 0) return { seller, matched, problems, input: null };

  const lines = [...merged.values()].map((l) => ({
    sku: l.sku,
    variantId: l.variantId,
    quantity: l.quantity,
    price: round(l.amount / l.quantity),
    details: l.details.join(" · ").slice(0, 300) || null,
  }));
  const isDelivery = order.isDelivery ?? Boolean(order.customerAddress);
  const shippingCost = isDelivery ? (order.deliveryCost ?? 0) : 0;
  // Se cobra siempre `finalAmount`: lo que lo separa de la suma son los descuentos y recargos de Pedix.
  const sum = lines.reduce((n, l) => n + l.price * l.quantity, 0) + shippingCost;
  const adjustment = order.finalAmount === null ? 0 : round(order.finalAmount - sum);
  const input: NewOrder = {
    source: "pedix",
    externalRef: order.pedixOrderId,
    // PENDIENTE: confirmar con Pedix la ruta real del pedido en su admin (MIGRATION.md).
    externalUrl: seller?.adminUrl && !order.pedixOrderId.startsWith(TEST_PREFIX) ? `${seller.adminUrl.replace(/\/+$/, "")}/pedidos/${encodeURIComponent(order.pedixOrderId)}` : null,
    createdAt: order.createdAtPedix ?? order.createdAt,
    sellerId: seller?.id ?? null,
    customerName: order.customerName?.trim().slice(0, 120) || "Sin nombre",
    customerPhone: order.customerPhone?.trim().slice(0, 40) ?? "",
    customerAddress: isDelivery ? order.customerAddress?.trim().slice(0, 300) || null : null,
    deliveryMethod: isDelivery ? "delivery" : "pickup",
    paymentMethod: PAYMENTS[order.paymentMethod?.trim().toUpperCase() ?? ""] ?? "other",
    // Lo que escribió el cliente: su observación y los campos propios de la tienda, uno por renglón.
    deliveryNote: [order.observations?.trim(), ...customFieldLines(raw.customFields)].filter(Boolean).join("\n").slice(0, 1000) || null,
    // El envío entra como un renglón más.
    shippingCost,
    adjustment,
    ...externalState(order),
    notes: notesOf(order, adjustment),
    items: lines,
  };
  return { seller, matched, problems, input };
}

const itemsOf = (db: Db, orderId: number) =>
  db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.position));

export type Importacion =
  /** `existing`: ya estaba en el gestor de antes. `seller`: null si la cuenta no es de ningún vendedor. */
  | { status: "imported" | "existing"; number: string; seller: string | null }
  /** Se canceló en Pedix. `number`: null si nunca llegó a entrar. `shipped`: la mercadería ya había salido, y no se canceló acá. */
  | { status: "cancelled"; number: string | null; shipped: boolean }
  | { status: "unresolved"; problems: string[] }
  | { status: "dismissed" };

/** Pasa un pedido de la bandeja al gestor, una sola vez. Si ya estaba, le copia lo que cambió en Pedix: el pago, el total y si se canceló. */
export const importOrder = (db: Db, id: number) =>
  db.transaction(async (tx): Promise<Importacion> => {
    // Dos entregas simultáneas: la segunda espera acá y encuentra el pedido ya creado.
    const [order] = await tx.select().from(orders).where(eq(orders.id, id)).for("update");
    if (!order) throw notFound("ese pedido de Pedix");
    if (order.salesOrderId !== null) {
      const number = `#${padNumber(order.salesOrderId)}`;
      const open = sql`${salesOrders.status} in ('pending', 'confirmed')`;
      const [updated] = await tx
        .update(salesOrders)
        .set({
          ...externalState(order),
          externalCancelledAt: order.cancelled ? sql`coalesce(${salesOrders.externalCancelledAt}, now())` : null,
          // Si no salió, alcanza con cancelarlo: su reserva se libera sola. Si ya salió, decide una persona.
          ...(order.cancelled ? { status: sql`case when ${open} then 'cancelled' else ${salesOrders.status} end` } : {}),
        })
        .where(eq(salesOrders.id, order.salesOrderId))
        .returning({ status: salesOrders.status });
      if (order.cancelled) return { status: "cancelled", number, shipped: updated!.status !== "cancelled" };
      const [existing] = await tx
        .select({ seller: sellers.name })
        .from(salesOrders)
        .leftJoin(sellers, eq(sellers.id, salesOrders.sellerId))
        .where(eq(salesOrders.id, order.salesOrderId));
      return { status: "existing", number, seller: existing!.seller };
    }
    if (order.cancelled) {
      await tx.update(orders).set({ dismissedAt: order.dismissedAt ?? new Date() }).where(eq(orders.id, id));
      return { status: "cancelled", number: null, shipped: false };
    }
    if (order.dismissedAt !== null) return { status: "dismissed" };

    const { input, seller, problems } = await prepare(tx, order, await itemsOf(tx, id));
    if (!input) return { status: "unresolved", problems };
    const created = await createOrder(tx, input);
    await tx.update(orders).set({ salesOrderId: created.id }).where(eq(orders.id, id));
    return { status: "imported", number: created.number, seller: seller?.name ?? null };
  });

const unresolved = and(isNull(orders.salesOrderId), isNull(orders.dismissedAt));

/** Reintenta lo que quedó por resolver, de una cuenta o de todas. Se llama al vincular una cuenta o un artículo. Devuelve los números de los que entraron. */
export async function importPending(db: Db, establishmentId?: string) {
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(unresolved, establishmentId === undefined ? undefined : eq(orders.establishmentId, establishmentId)))
    .orderBy(asc(orders.id));
  const imported: string[] = [];
  for (const { id } of rows) {
    const result = await importOrder(db, id);
    if (result.status === "imported") imported.push(result.number);
  }
  return imported;
}

const productRef = z.object({ productId: z.string().min(1).max(300), presentation: z.string().max(2000).default("") });
const resolveBody = z.object({
  links: z.array(productRef.extend({ sku, variantId: z.number().int().positive().nullish() })).max(200).default([]),
});
const linkBody = z.object({
  links: z.array(productRef.extend({ establishmentId: z.string().min(1).max(200), sku, variantId: z.number().int().positive().nullish() })).min(1).max(200),
});
const unlinkBody = productRef.extend({ establishmentId: z.string().min(1).max(200) });

type Link = z.infer<typeof linkBody>["links"][number] & { name: string };

/** Guarda a qué artículo corresponde cada producto de una cuenta; si ya estaba vinculado, lo cambia. */
const saveLinks = (db: Db, links: Link[]) =>
  db.transaction(async (tx) => {
    await lineVariants(tx, links);
    for (const link of links) {
      const row = { ...link, variantId: link.variantId ?? null };
      await tx
        .insert(pedixProductLinks)
        .values(row)
        .onConflictDoUpdate({
          target: [pedixProductLinks.establishmentId, pedixProductLinks.productId, pedixProductLinks.presentation],
          set: { sku: row.sku, variantId: row.variantId, name: row.name },
        });
    }
  });

/** /api/pedix: lo que llegó por el webhook y todavía no es un pedido del gestor. */
export function pedixInboxRoutes(app: FastifyInstance, db: Db) {
  const view = { config: { can: [["orders", "view"]] } } as const;
  const edit = { config: { can: [["orders", "edit"]] } } as const;

  const linkedAccounts = db.select({ account: sellers.pedixEstablishmentId }).from(sellers).where(isNotNull(sellers.pedixEstablishmentId));
  /** Con un vendedor asignado, solo lo de su cuenta de Pedix y, si ve los pedidos sin vendedor, lo de las cuentas de nadie. */
  const ownAccount = async ({ user }: FastifyRequest, column: AnyPgColumn) => {
    const scope = sellerScope(user);
    if (scope === null) return undefined;
    const [seller] = await db.select({ account: sellers.pedixEstablishmentId }).from(sellers).where(eq(sellers.id, scope.sellerId));
    return or(eq(column, seller?.account ?? ""), scope.unassigned ? notInArray(column, linkedAccounts) : undefined);
  };

  // La app abierta la consulta cada pocos segundos para avisar de los nuevos: sin log, y solo dos números.
  app.get("/orders/latest", { ...view, logLevel: "warn" }, async (req) => {
    const scope = sellerScope(req.user);
    const [order] = await db.select({ id: max(salesOrders.id) }).from(salesOrders).where(scopeWhere(scope, salesOrders.sellerId));
    const [inbox] = await db.select({ id: max(orders.id) }).from(orders).where(and(unresolved, await ownAccount(req, orders.establishmentId)));
    return { order: order?.id ?? 0, inbox: inbox?.id ?? 0 };
  });

  app.get("/pedix/inbox", view, async (req) => {
    const { after } = parse(afterQuery, req.query);
    const own = await ownAccount(req, orders.establishmentId);
    const rows = await db.select().from(orders).where(and(unresolved, own, after === undefined ? undefined : gt(orders.id, after))).orderBy(desc(orders.createdAt)).limit(100);
    // A la vez: de a uno, cada pedido esperaba las consultas de todos los anteriores.
    const pending = await Promise.all(rows.map(async (order) => {
      const { seller, matched, problems } = await prepare(db, order, await itemsOf(db, order.id));
      return {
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
      };
    }));
    // Pushes que ni siquiera se pudieron leer: el contenido original sigue en `pedix_events`.
    const unreadable = await db
      .select({ id: pedixEvents.id, receivedAt: pedixEvents.receivedAt, error: pedixEvents.error })
      .from(pedixEvents)
      .where(and(eq(pedixEvents.status, "failed"), gte(pedixEvents.receivedAt, daysAgo(7)), own && eq(pedixEvents.id, -1)))
      .orderBy(desc(pedixEvents.receivedAt))
      .limit(50);
    // Cuentas que ya mandaron pedidos y no son de ningún vendedor: para vincularlas sin copiar el identificador a mano.
    const accounts = own ? [] : await db
      .selectDistinct({ id: orders.establishmentId })
      .from(orders)
      .where(and(notInArray(orders.establishmentId, linkedAccounts), ne(orders.establishmentId, TEST_ACCOUNT)))
      .limit(50);
    return { orders: pending, unreadable, accounts: accounts.map((a) => a.id) };
  });

  app.post("/pedix/inbox/:id/import", edit, async (req) => {
    const { id } = parse(idParam, req.params);
    const { links } = parse(resolveBody, req.body ?? {});
    const [order] = await db.select().from(orders).where(and(eq(orders.id, id), await ownAccount(req, orders.establishmentId)));
    if (!order) throw notFound("ese pedido de Pedix");
    if (links.length > 0) {
      const matched = await matchItems(db, order.establishmentId, await itemsOf(db, id));
      await saveLinks(db, links.map((link) => {
        const own = matched.find((m) => m.productId === link.productId && m.presentation === link.presentation);
        if (!own) throw notFound("ese artículo en el pedido de Pedix");
        return { ...link, establishmentId: order.establishmentId, name: itemName(own.item) };
      }));
    }
    const result = await importOrder(db, id);
    // El mismo artículo pudo estar frenando otros pedidos de la cuenta.
    if (links.length > 0) await importPending(db, order.establishmentId);
    if (result.status === "unresolved") throw new ApiError(409, "unresolved", result.problems.join(" "));
    if (result.status === "dismissed" || result.status === "cancelled") throw new ApiError(409, "dismissed", "Ese pedido ya se había descartado o cancelado.");
    return result;
  });

  app.post("/pedix/inbox/:id/dismiss", edit, async (req, reply) => {
    const { id } = parse(idParam, req.params);
    const dismissed = await db
      .update(orders)
      .set({ dismissedAt: new Date() })
      .where(and(eq(orders.id, id), unresolved, await ownAccount(req, orders.establishmentId)))
      .returning({ id: orders.id });
    if (dismissed.length === 0) throw new ApiError(409, "already_resolved", "Ese pedido ya está en el gestor o ya se descartó.");
    return reply.code(204).send();
  });

  app.get("/pedix/links", view, async (req) =>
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
      .where(await ownAccount(req, pedixProductLinks.establishmentId))
      .orderBy(asc(pedixProductLinks.name), asc(pedixProductLinks.presentation)),
  );

  /** Vincula productos de los pedidos en espera, de una o varias cuentas, y crea los pedidos que quedaron completos. */
  app.post("/pedix/links", edit, async (req) => {
    const { links } = parse(linkBody, req.body);
    const accounts = [...new Set(links.map((l) => l.establishmentId))];
    const waiting = await db
      .select({ account: orders.establishmentId, item: orderItems })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(unresolved, inArray(orders.establishmentId, accounts), await ownAccount(req, orders.establishmentId)));
    const keyOf = (account: string, ref: { productId: string; presentation: string }) => JSON.stringify([account, ref.productId, ref.presentation]);
    const names = new Map(waiting.map((w) => [keyOf(w.account, refOf(w.item)), itemName(w.item)]));
    await saveLinks(db, links.map((link) => {
      const name = names.get(keyOf(link.establishmentId, link));
      if (name === undefined) throw notFound("ese artículo en los pedidos de Pedix por resolver");
      return { ...link, name };
    }));
    const imported: string[] = [];
    for (const account of accounts) imported.push(...(await importPending(db, account)));
    return { imported };
  });

  pedixMessagesRoutes(app, db, ownAccount);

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
          await ownAccount(req, pedixProductLinks.establishmentId),
        ),
      );
    return reply.code(204).send();
  });
}
