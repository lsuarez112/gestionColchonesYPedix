import { and, asc, desc, eq, gt, gte, inArray, isNull, ne, or, type SQL } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { paymentLinks, paymentPlans, salesOrders } from "../../db/schema.ts";
import { ApiError, daysAgo, idParam, invalid, name, notFound, padNumber, parse } from "../manager/http.ts";
import { inScope, scopeWhere, sellerScope } from "../manager/permissions.ts";
import type { MercadoPago, MercadoPagoModes, Order } from "./mercadopago.ts";

const cents = z.number().multipleOf(0.01);
const terms = {
  installments: z.number().int().min(1).max(36),
  surchargePercent: cents.min(0).max(200),
  interestFree: z.enum(["none", "upTo", "only"]).default("none"),
};
const plan = z.object({ name, ...terms });
const newLink = z.object({
  requestId: z.uuid(),
  orderId: z.number().int().positive().nullish(),
  /** Lo que lee el cliente al pagar. */
  title: name,
  amount: cents.min(1).max(1_000_000_000),
  ...terms,
  /** Una orden de Mercado Pago siempre vence. */
  expiresInDays: z.number().int().min(1).max(30),
  /** Mercado Pago lo exige. No se guarda. */
  payerEmail: z.email().max(128),
  /** Solo administradores. Con las credenciales de prueba, no cobra de verdad. */
  test: z.boolean().default(false),
  /** El link que este reemplaza (otro monto, otras cuotas): se anula antes, así el cliente no paga dos veces. */
  replaces: z.number().int().positive().optional(),
});

const withSurcharge = (amount: number, percent: number) => Math.round(amount * (100 + percent)) / 100;

async function listLinks(db: Db, where: SQL | undefined) {
  const rows = await db.select().from(paymentLinks).where(where).orderBy(desc(paymentLinks.id));
  return rows.map(({ requestId: _r, mpOrderId: _o, ...link }) => ({
    ...link,
    orderNumber: link.orderId && `#${padNumber(link.orderId)}`,
    status: link.status === "active" && link.expiresAt && link.expiresAt < new Date() ? ("expired" as const) : link.status,
  }));
}
const getLink = async (db: Db, id: number) => (await listLinks(db, eq(paymentLinks.id, id)))[0]!;

async function createLink(db: Db, mp: MercadoPago, input: z.output<typeof newLink>, userId: string) {
  const { expiresInDays, payerEmail, requestId, orderId, title, amount, installments, surchargePercent, interestFree, test } = input;
  const existing = () => listLinks(db, eq(paymentLinks.requestId, requestId));
  const [before] = await existing();
  if (before) return before;

  if (orderId) {
    const [order] = await db.select({ status: salesOrders.status }).from(salesOrders).where(eq(salesOrders.id, orderId));
    if (!order) throw notFound("ese pedido");
    if (order.status === "cancelled") throw new ApiError(409, "order_closed", "El pedido está cancelado: no se puede cobrar.");
  }
  const total = withSurcharge(amount, surchargePercent);
  const expiresAt = new Date(Date.now() + expiresInDays * 86_400_000);
  const { id: mpOrderId, url } = await mp.createOrder({ reference: requestId, title, total, installments, interestFree, expiresInDays, payerEmail });
  // Dos envíos a la vez del mismo `requestId`: Mercado Pago devuelve la misma orden y se guarda una vez.
  await db
    .insert(paymentLinks)
    .values({ requestId, orderId, title, amount, installments, surchargePercent, interestFree, total, expiresAt, mpOrderId, url, test, createdBy: userId })
    .onConflictDoNothing({ target: paymentLinks.requestId });
  return (await existing())[0]!;
}

/** Pasa al link el estado de su orden, leída de Mercado Pago. Una orden se paga una sola vez. */
export async function applyOrder(db: Db, order: Order) {
  const update = (changes: Partial<typeof paymentLinks.$inferInsert>, where?: SQL) =>
    db.update(paymentLinks).set(changes).where(and(eq(paymentLinks.mpOrderId, order.id), where));

  if (order.status === "processed") {
    const payment = order.transactions?.payments?.find((p) => p.status === "processed");
    await update(
      {
        // Vale también si estaba cancelado o vencido: la plata entró.
        status: "paid",
        paymentId: payment?.id ?? null,
        paidAt: order.last_updated_date ?? new Date(),
        paidInstallments: payment?.payment_method?.installments ?? null,
      },
      ne(paymentLinks.status, "paid"),
    );
  } else if (["refunded", "charged_back"].includes(order.status)) {
    await update({ status: "refunded" });
  } else if (order.status === "canceled") {
    // También llega así al vencer: ese queda como vencido.
    await update({ status: "cancelled" }, and(eq(paymentLinks.status, "active"), or(isNull(paymentLinks.expiresAt), gt(paymentLinks.expiresAt, new Date()))));
  }
}

export function paymentRoutes(app: FastifyInstance, db: Db, mercadoPago: MercadoPagoModes) {
  const view = { config: { can: [["payments", "view"]] } } as const;
  const edit = { config: { can: [["payments", "edit"]] } } as const;
  const admin = { config: { admin: true } };
  const connected = ({ test }: { test: boolean }) => {
    const mp = mercadoPago[test ? "test" : "live"];
    if (!mp) throw new ApiError(409, "mercado_pago_off", `Mercado Pago todavía no está conectado${test ? " en modo de prueba" : ""}. Pedíselo a un administrador.`);
    return mp;
  };
  /** Con un vendedor asignado: los links de sus pedidos y los sueltos que generó. */
  const ownLinks = ({ user }: FastifyRequest) => {
    const scope = sellerScope(user);
    if (scope === null) return undefined;
    const ownOrders = db.select({ id: salesOrders.id }).from(salesOrders).where(scopeWhere(scope, salesOrders.sellerId));
    return or(inArray(paymentLinks.orderId, ownOrders), and(isNull(paymentLinks.orderId), eq(paymentLinks.createdBy, user.id)));
  };
  const findLink = async (req: FastifyRequest, params: unknown = req.params) => {
    const [link] = await db.select().from(paymentLinks).where(and(eq(paymentLinks.id, parse(idParam, params).id), ownLinks(req)));
    if (!link) throw notFound("ese link");
    return link;
  };

  app.get("/payments/modes", view, async () => ({ live: !!mercadoPago.live, test: !!mercadoPago.test }));

  /**
   * Lo que ve el cliente al volver de pagar: sin sesión, con el id que solo está en su link. Confirma el pago con Mercado
   * Pago en el momento, sin esperar el aviso y sin creerle a los datos de la URL.
   */
  app.get("/payments/return/:requestId", { config: { public: true } }, async (req) => {
    const { requestId } = parse(z.object({ requestId: z.uuid() }), req.params);
    const [stored] = await db.select().from(paymentLinks).where(eq(paymentLinks.requestId, requestId));
    if (!stored) throw notFound("ese pago");
    let processing = false;
    if (stored.status === "active") {
      const order = await connected(stored).getOrder(stored.mpOrderId);
      if (order) await applyOrder(db, order);
      processing = !!order && ["processing", "action_required"].includes(order.status);
    }
    const { title, total, status, url, test } = (await getLink(db, stored.id));
    return { title, total, test, status: processing ? "processing" : status, url: status === "active" && !processing ? url : null };
  });

  app.get("/payments/plans", view, () =>
    db.select().from(paymentPlans).orderBy(asc(paymentPlans.installments), asc(paymentPlans.surchargePercent), asc(paymentPlans.id)),
  );
  app.post("/payments/plans", admin, async (req) => (await db.insert(paymentPlans).values(parse(plan, req.body)).returning())[0]);
  app.patch("/payments/plans/:id", admin, async (req) => {
    const { id } = parse(idParam, req.params);
    const [saved] = await db.update(paymentPlans).set(parse(plan, req.body)).where(eq(paymentPlans.id, id)).returning();
    if (!saved) throw notFound("ese plan");
    return saved;
  });
  app.delete("/payments/plans/:id", admin, async (req, reply) => {
    const { id } = parse(idParam, req.params);
    const gone = await db.delete(paymentPlans).where(eq(paymentPlans.id, id)).returning({ id: paymentPlans.id });
    if (!gone.length) throw notFound("ese plan");
    return reply.code(204).send();
  });

  app.get("/payments/links", view, (req) =>
    listLinks(db, and(or(eq(paymentLinks.status, "active"), gte(paymentLinks.createdAt, daysAgo(90))), ownLinks(req))),
  );
  /** Anula un link en Mercado Pago y acá. Si justo se pagó, queda pagado; si se está pagando, 409. */
  const cancelLink = async (link: typeof paymentLinks.$inferSelect) => {
    if (link.status === "active") {
      const order = await connected(link).cancelOrder(link.mpOrderId);
      if (order && ["processing", "action_required"].includes(order.status)) {
        throw new ApiError(409, "payment_in_process", "Hay un pago en proceso con este link: no se puede cancelar.");
      }
      if (order) await applyOrder(db, order);
      // Si justo se pagó, queda pagado.
      await db.update(paymentLinks).set({ status: "cancelled" }).where(and(eq(paymentLinks.id, link.id), eq(paymentLinks.status, "active")));
    }
    return getLink(db, link.id);
  };

  app.post("/payments/links", edit, async (req) => {
    const input = parse(newLink, req.body);
    if (input.test && req.user.role !== "admin") throw new ApiError(403, "forbidden", "Solo un administrador puede generar links de prueba.");
    const scope = sellerScope(req.user);
    if (scope !== null && input.orderId) {
      const [order] = await db.select({ sellerId: salesOrders.sellerId }).from(salesOrders).where(eq(salesOrders.id, input.orderId));
      if (!order || !inScope(scope, order.sellerId)) throw notFound("ese pedido");
    }
    if (input.replaces) {
      const [before] = await listLinks(db, eq(paymentLinks.requestId, input.requestId));
      // Un reintento del mismo pedido: el viejo ya se anuló y el nuevo existe.
      if (before) return before;
      const old = await findLink(req, { id: input.replaces });
      if (old.orderId !== (input.orderId ?? null)) throw invalid("Ese link es de otro pedido.");
      if ((await cancelLink(old)).status === "paid") throw new ApiError(409, "link_paid", "El link anterior ya se pagó: no hace falta otro.");
    }
    return createLink(db, connected(input), input, req.user.id);
  });
  app.post("/payments/links/:id/cancel", edit, async (req) => cancelLink(await findLink(req)));
  /** Le pregunta a Mercado Pago, por si el aviso no llegó. */
  app.post("/payments/links/:id/check", edit, async (req) => {
    const link = await findLink(req);
    const order = await connected(link).getOrder(link.mpOrderId);
    if (order) await applyOrder(db, order);
    return getLink(db, link.id);
  });
}
