import Fastify, { type FastifyServerOptions } from "fastify";
import type { DestinoEventos } from "./modules/pedix/types.ts";
import type { VerificadorJwt } from "./modules/pedix/verifyPubSubJwt.ts";
import { rutaWebhookPedix } from "./modules/pedix/webhook.route.ts";

type Dependencias = {
  verificar: VerificadorJwt;
  destino: DestinoEventos;
  logger?: FastifyServerOptions["logger"];
};

export async function crearApp({ verificar, destino, logger = false }: Dependencias) {
  const app = Fastify({
    logger,
    bodyLimit: 5 * 1024 * 1024,
    // Detrás de Traefik: la IP real del cliente viene en X-Forwarded-For.
    trustProxy: true,
  });

  // Sin dependencias externas: lo usa el healthcheck del contenedor.
  app.get("/health", { logLevel: "silent" }, async () => ({ ok: true }));

  await app.register(rutaWebhookPedix, { verificar, destino });
  return app;
}
