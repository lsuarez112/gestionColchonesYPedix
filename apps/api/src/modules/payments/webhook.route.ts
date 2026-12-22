import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Db } from "../../db/client.ts";
import { paymentLinks } from "../../db/schema.ts";
import { handleError } from "../manager/http.ts";
import { applyOrder } from "./links.ts";
import type { MercadoPagoModes } from "./mercadopago.ts";

/**
 * POST /webhooks/mercadopago: avisos de órdenes. Del aviso solo se toma el id; el estado se lee de la API.
 *
 *   401  Sin firma válida, o falta configurar Mercado Pago.
 *   200  Aplicado, o no corresponde a un link del gestor (también el de "Simular notificación").
 *   5xx  Falló la base o Mercado Pago: lo vuelve a mandar.
 */
export async function mercadoPagoWebhook(app: FastifyInstance, { db, mercadoPago }: { db: Db; mercadoPago: MercadoPagoModes }) {
  app.setErrorHandler(handleError);

  app.post<{ Querystring: Record<string, unknown> }>("/webhooks/mercadopago", async (req, reply) => {
    const text = (value: unknown) => (typeof value === "string" ? value : undefined);
    const id = text(req.query["data.id"]);
    // La clave es de la aplicación: firma igual los avisos de prueba y los de producción.
    if (!(mercadoPago.live ?? mercadoPago.test)?.isSigned(id, text(req.headers["x-request-id"]), text(req.headers["x-signature"]))) {
      req.log.warn("mercado pago: aviso rechazado, firma inválida");
      return reply.code(401).send({ error: "no autorizado" });
    }
    const [link] = id ? await db.select({ id: paymentLinks.id, test: paymentLinks.test }).from(paymentLinks).where(eq(paymentLinks.mpOrderId, id)) : [];
    if (id && link) {
      const order = await mercadoPago[link.test ? "test" : "live"]?.getOrder(id);
      if (order) await applyOrder(db, order);
      else req.log.warn({ linkId: link.id }, "mercado pago: la orden no existe");
    }
    return { ok: true };
  });
}
