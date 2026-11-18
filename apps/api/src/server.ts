import { crearApp } from "./app.ts";
import { cargarConfig } from "./config.ts";
import type { DestinoEventos } from "./modules/pedix/types.ts";
import { crearVerificadorPubSub, sinVerificacion } from "./modules/pedix/verifyPubSubJwt.ts";

const config = cargarConfig();

// TODO(fase 2): reemplazar por la persistencia idempotente (pedix_events + orders).
// Hasta entonces los eventos NO se guardan: no apuntar la suscripción de Pedix a este servicio.
const destinoProvisorio: DestinoEventos = { recibir: async () => {} };

const app = await crearApp({
  verificar: config.SKIP_JWT_VERIFY
    ? sinVerificacion
    : crearVerificadorPubSub({
        audience: config.PUBSUB_AUDIENCE!,
        serviceAccountEmail: config.PUBSUB_SERVICE_ACCOUNT_EMAIL!,
      }),
  destino: destinoProvisorio,
  logger: { level: config.NODE_ENV === "production" ? "info" : "debug" },
});

if (config.SKIP_JWT_VERIFY) app.log.warn("SKIP_JWT_VERIFY activo: el webhook acepta pedidos sin JWT");

for (const señal of ["SIGINT", "SIGTERM"] as const) {
  process.once(señal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ host: config.HOST, port: config.PORT });
