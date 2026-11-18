import type { FastifyInstance } from "fastify";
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
  app.post("/webhooks/pedix", async (req, reply) => {
    const jwt = await verificar(req.headers.authorization);
    if (!jwt.ok) {
      req.log.warn({ motivo: jwt.motivo }, "pedix: push rechazado");
      return reply.code(401).send({ error: "no autorizado" });
    }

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
