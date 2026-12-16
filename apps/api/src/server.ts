import { crearApp } from "./app.ts";
import { cargarConfig } from "./config.ts";
import { conectar, conectarPglite } from "./db/client.ts";
import { ensureAdmin } from "./modules/manager/auth.ts";
import { crearRepositorioPedidos } from "./modules/pedix/orders.repository.ts";
import { conTokenDePrueba, crearVerificadorPubSub, sinConfigurar, sinVerificacion } from "./modules/pedix/verifyPubSubJwt.ts";

const config = cargarConfig();

// Conecta y aplica las migraciones pendientes antes de aceptar pedidos.
const { db, cerrar } = config.DATABASE_URL
  ? await conectar(config.DATABASE_URL)
  : await conectarPglite(config.PGLITE_DIR);

const { PUBSUB_AUDIENCE: audience, PUBSUB_SERVICE_ACCOUNT_EMAIL: serviceAccountEmail } = config;
const jwtConfigurado = audience !== undefined && serviceAccountEmail !== undefined;

const verificarJwt = config.SKIP_JWT_VERIFY
  ? sinVerificacion
  : jwtConfigurado
    ? crearVerificadorPubSub({ audience, serviceAccountEmail })
    : sinConfigurar;

const app = await crearApp({
  verificar: config.WEBHOOK_TEST_TOKEN ? conTokenDePrueba(config.WEBHOOK_TEST_TOKEN, verificarJwt) : verificarJwt,
  destino: crearRepositorioPedidos(db),
  logger: { level: config.NODE_ENV === "production" ? "info" : "debug" },
  db,
  secureCookies: config.NODE_ENV === "production",
});

if (config.SKIP_JWT_VERIFY) app.log.warn("SKIP_JWT_VERIFY activo: el webhook acepta pedidos sin JWT");
else if (!jwtConfigurado) app.log.warn("Pedix sin configurar: el webhook rechaza todos los pedidos con 401");
if (config.WEBHOOK_TEST_TOKEN) app.log.warn("WEBHOOK_TEST_TOKEN activo: el webhook acepta pedidos de prueba con ese token");

if (!(await ensureAdmin(db, config.ADMIN_EMAIL, config.ADMIN_PASSWORD))) {
  app.log.warn("No hay administrador: definir ADMIN_EMAIL y ADMIN_PASSWORD y reiniciar");
}
if (config.SEED_DEMO) {
  const { seedDemo } = await import("./seed.ts");
  await seedDemo(db);
}

for (const señal of ["SIGINT", "SIGTERM"] as const) {
  process.once(señal, () => {
    void app
      .close()
      .then(cerrar)
      .finally(() => process.exit(0));
  });
}

await app.listen({ host: config.HOST, port: config.PORT });
