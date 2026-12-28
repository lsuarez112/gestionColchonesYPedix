import { sql } from "drizzle-orm";
import Fastify, { type FastifyServerOptions } from "fastify";
import type { Db } from "./db/client.ts";
import { authRoutes, requireSession } from "./modules/manager/auth.ts";
import { catalogRoutes } from "./modules/manager/catalog.ts";
import { documentRoutes } from "./modules/manager/documents.ts";
import { acceptEmptyJson, handleError, notFound } from "./modules/manager/http.ts";
import { orderRoutes } from "./modules/manager/orders.ts";
import { photoRoutes } from "./modules/manager/photos.ts";
import type { MercadoPagoModes } from "./modules/payments/mercadopago.ts";
import { paymentRoutes } from "./modules/payments/links.ts";
import { mercadoPagoWebhook } from "./modules/payments/webhook.route.ts";
import { pedixInboxRoutes } from "./modules/pedix/inbox.ts";
import { pedixSimulatorRoutes } from "./modules/pedix/simulator.ts";
import type { DestinoEventos } from "./modules/pedix/types.ts";
import type { VerificadorJwt } from "./modules/pedix/verifyPubSubJwt.ts";
import { rutaWebhookPedix } from "./modules/pedix/webhook.route.ts";

type Dependencias = {
  verificar: VerificadorJwt;
  destino: DestinoEventos;
  logger?: FastifyServerOptions["logger"];
  /** Con base de datos se publica también /api (docs/api-contract.md). */
  db?: Db;
  secureCookies?: boolean;
  /** Sin ninguno no se generan links de pago ni se aceptan avisos de Mercado Pago. */
  mercadoPago?: MercadoPagoModes;
};

export async function crearApp({ verificar, destino, logger = false, db, secureCookies = false, mercadoPago = {} }: Dependencias) {
  const app = Fastify({
    logger,
    // Alcanza para un pedido de 200 renglones. Parte de las rutas lee el cuerpo sin sesión: no subirlo acá.
    bodyLimit: 64 * 1024,
    // Solo se le cree a Traefik: vale la última IP de X-Forwarded-For, las anteriores las escribe el cliente.
    trustProxy: (_address, hop) => hop === 0,
  });

  // Sin dependencias externas: lo usa el healthcheck del contenedor.
  app.get("/health", { logLevel: "silent" }, async () => ({ ok: true }));

  await app.register(rutaWebhookPedix, { verificar, destino });

  if (db) {
    await app.register(mercadoPagoWebhook, { db, mercadoPago });
    // Encapsulado: ni la sesión ni el formato de errores alcanzan al webhook.
    await app.register(
      async (api) => {
        api.setErrorHandler(handleError);
        api.setNotFoundHandler(() => {
          throw notFound("esa dirección");
        });
        acceptEmptyJson(api);
        requireSession(api, db);
        // Para el monitoreo: a diferencia de /health, falla si no responde la base.
        api.get("/health", { logLevel: "silent", config: { public: true } }, async () => {
          await db.execute(sql`select 1`);
          return { ok: true };
        });
        authRoutes(api, db, secureCookies);
        catalogRoutes(api, db);
        photoRoutes(api, db);
        orderRoutes(api, db);
        documentRoutes(api, db);
        pedixInboxRoutes(api, db);
        pedixSimulatorRoutes(api, db, destino);
        paymentRoutes(api, db, mercadoPago);
      },
      { prefix: "/api" },
    );
  }
  return app;
}
