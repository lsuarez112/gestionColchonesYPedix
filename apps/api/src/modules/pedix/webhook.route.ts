import { DrizzleQueryError } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { handleError } from "../manager/http.ts";
import { decodificarMensaje } from "./decodeMessage.ts";
import { sobrePubSub, type DestinoEventos } from "./types.ts";
import type { VerificadorJwt } from "./verifyPubSubJwt.ts";

type Opciones = {
  verificar: VerificadorJwt;
  destino: DestinoEventos;
};

/**
 * POST /webhooks/pedix: recibe el push de Pub/Sub con cada pedido.
 *
 * Códigos de respuesta, pensados para los reintentos de Pub/Sub (reintenta todo lo que no sea 2xx):
 *   401  JWT ausente o inválido. No se lee el cuerpo ni se toca la base.
 *   400  El cuerpo no es un push de Pub/Sub.
 *   204  Evento entregado al destino, aunque el pedido no se haya podido leer (queda el crudo).
 *   500  El destino falló: Pub/Sub lo vuelve a entregar.
 */
export async function rutaWebhookPedix(app: FastifyInstance, { verificar, destino }: Opciones) {
  // El error de Drizzle trae los datos del cliente en el mensaje: se sigue solo con la causa, siempre como 500.
  app.setErrorHandler((error, req, reply) =>
    handleError(error instanceof DrizzleQueryError ? error.cause : error, req, reply),
  );

  // En onRequest: sin un JWT válido no se llega a leer el cuerpo.
  app.addHook("onRequest", async (req, reply) => {
    const jwt = await verificar(req.headers.authorization);
    if (!jwt.ok) {
      req.log.warn({ motivo: jwt.motivo }, "pedix: push rechazado");
      return reply.code(401).send({ error: "no autorizado" });
    }
  });

  app.post("/webhooks/pedix", { bodyLimit: 5 * 1024 * 1024 }, async (req, reply) => {
    const sobre = sobrePubSub.safeParse(req.body);
    if (!sobre.success) {
      req.log.warn("pedix: el cuerpo no es un push de Pub/Sub");
      return reply.code(400).send({ error: "cuerpo inválido" });
    }

    const evento = decodificarMensaje(sobre.data, req.body);
    await destino.recibir(evento);

    // Sin datos personales en los logs: solo identificadores.
    req.log.info(
      {
        message_id: evento.messageId,
        pedix_order_id: evento.pedido?.id ?? null,
        event_type: evento.eventType,
        error_de_lectura: evento.errorDeLectura,
      },
      "pedix: evento recibido",
    );
    return reply.code(204).send();
  });
}
