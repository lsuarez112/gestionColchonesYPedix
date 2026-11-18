import { crearApp } from "./app.ts";
import { cargarConfig } from "./config.ts";
import { conectar } from "./db/client.ts";
import { crearRepositorioPedidos } from "./modules/pedix/orders.repository.ts";
import { crearVerificadorPubSub, sinConfigurar, sinVerificacion } from "./modules/pedix/verifyPubSubJwt.ts";

const config = cargarConfig();

// Conecta y aplica las migraciones pendientes antes de aceptar pedidos.
const { db, cerrar } = await conectar(config.DATABASE_URL);

const { PUBSUB_AUDIENCE: audience, PUBSUB_SERVICE_ACCOUNT_EMAIL: serviceAccountEmail } = config;
const jwtConfigurado = audience !== undefined && serviceAccountEmail !== undefined;

const app = await crearApp({
  verificar: config.SKIP_JWT_VERIFY
    ? sinVerificacion
    : jwtConfigurado
      ? crearVerificadorPubSub({ audience, serviceAccountEmail })
      : sinConfigurar,
  destino: crearRepositorioPedidos(db),
  logger: { level: config.NODE_ENV === "production" ? "info" : "debug" },
});

if (config.SKIP_JWT_VERIFY) app.log.warn("SKIP_JWT_VERIFY activo: el webhook acepta pedidos sin JWT");
else if (!jwtConfigurado) app.log.warn("Pedix sin configurar: el webhook rechaza todos los pedidos con 401");

for (const señal of ["SIGINT", "SIGTERM"] as const) {
  process.once(señal, () => {
    void app
      .close()
      .then(cerrar)
      .finally(() => process.exit(0));
  });
}

await app.listen({ host: config.HOST, port: config.PORT });
