import { DrizzleQueryError } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { handleError } from "../manager/http.ts";
import { decodificarMensaje } from "./decodeMessage.ts";
import { sobrePubSub, type DestinoEventos, type Recepcion } from "./types.ts";
import type { VerificadorJwt } from "./verifyPubSubJwt.ts";

type Opciones = {
  verificar: VerificadorJwt;
  destino: DestinoEventos;
};

/** Qué pasó, en una frase. Sin datos del cliente. */
export function mensaje(r: Recepcion): string {
  if (r.result === "failed") return "No se pudo leer el pedido. Se guardó el contenido original para revisarlo.";
  const { gestor } = r;
  if (gestor.status === "imported") return `Pedido ${gestor.number} creado en el gestor ${gestor.seller ? `para ${gestor.seller}` : "sin vendedor: ninguno tiene esa cuenta de Pedix"}.`;
  if (gestor.status === "unresolved") return "Pedido recibido. Falta completar datos para pasarlo al gestor.";
  if (gestor.status === "dismissed") return "No se pasó al gestor: el equipo lo había descartado, o es un cambio en un pedido de hace más de una semana.";
  if (gestor.status === "cancelled") {
    if (!gestor.number) return "El pedido está cancelado en Pedix: no se pasó al gestor.";
    return gestor.shipped
      ? `Pedix canceló el pedido ${gestor.number}, pero la mercadería ya había salido: queda como está, con un aviso.`
      : `Pedix canceló el pedido ${gestor.number}: quedó cancelado y su stock, libre.`;
  }
  return r.result === "updated"
    ? `Pedix mandó cambios del pedido ${gestor.number}: se actualizaron el pago y el total que informa. Los artículos y los datos del cliente no se tocan.`
    : `El pedido ya estaba en el gestor (${gestor.number}): no se hizo ningún cambio.`;
}

/**
 * POST /webhooks/pedix: recibe el push de Pub/Sub con cada pedido.
 *
 * Códigos de respuesta, pensados para los reintentos de Pub/Sub (reintenta todo lo que no sea 2xx):
 *   401  JWT ausente o inválido. No se lee el cuerpo ni se toca la base.
 *   400  El cuerpo no es un push de Pub/Sub.
 *   200  Evento guardado, aunque el pedido no se haya podido leer (queda el crudo). El cuerpo dice qué pasó;
 *        Pub/Sub lo ignora.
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
      return reply.code(400).send({
        error: "cuerpo inválido",
        message: "No es un push de Pub/Sub: el pedido va en base64 dentro de message.data, junto con message.messageId.",
      });
    }

    const evento = decodificarMensaje(sobre.data, req.body);
    const recepcion = await destino.recibir(evento);

    // Sin datos personales en los logs: solo identificadores.
    req.log.info(
      {
        message_id: evento.messageId,
        pedix_order_id: evento.pedido?.id ?? null,
        event_type: evento.eventType,
        result: recepcion.result,
        gestor: recepcion.result === "failed" ? null : recepcion.gestor.status,
        error_de_lectura: evento.errorDeLectura,
      },
      "pedix: evento recibido",
    );
    return reply.send({
      ...recepcion,
      message: mensaje(recepcion),
      messageId: evento.messageId,
      pedixOrderId: evento.pedido ? String(evento.pedido.id) : null,
    });
  });
}
