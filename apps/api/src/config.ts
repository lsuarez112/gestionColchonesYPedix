import { z } from "zod";

const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const vacioComoAusente = (v: unknown) => (v === "" ? undefined : v);

const esquema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    PUBSUB_AUDIENCE: z.preprocess(vacioComoAusente, z.string().optional()),
    PUBSUB_SERVICE_ACCOUNT_EMAIL: z.preprocess(vacioComoAusente, z.email().optional()),
    SKIP_JWT_VERIFY: flag,
    /** Token fijo para pedidos de prueba (Postman). Vacía: apagado. */
    WEBHOOK_TEST_TOKEN: z.preprocess(vacioComoAusente, z.string().regex(/^[A-Za-z0-9]{32,}$/, "32 letras o números como mínimo").optional()),
    /** Dirección pública del gestor: el cliente vuelve a ella después de pagar. Vacía: se queda en Mercado Pago. */
    PUBLIC_URL: z.preprocess(vacioComoAusente, z.url({ protocol: /^https$/ }).optional()),
    /** Credencial de la cuenta de Mercado Pago que cobra. Vacía: no se pueden generar links de pago. */
    MERCADOPAGO_ACCESS_TOKEN: z.preprocess(vacioComoAusente, z.string().optional()),
    /** Credencial de prueba de la misma aplicación: los administradores pueden generar links que no cobran de verdad. */
    MERCADOPAGO_TEST_ACCESS_TOKEN: z.preprocess(vacioComoAusente, z.string().optional()),
    /** Clave secreta de los Webhooks (Tus integraciones). Vacía: se rechazan todos los avisos de pago. */
    MERCADOPAGO_WEBHOOK_SECRET: z.preprocess(vacioComoAusente, z.string().optional()),
    /** Obligatoria en producción. Sin ella se usa PGlite (Postgres embebido). */
    DATABASE_URL: z.preprocess(vacioComoAusente, z.url({ protocol: /^postgres(ql)?$/ }).optional()),
    /** Carpeta de PGlite, o "memory". */
    PGLITE_DIR: z.preprocess(vacioComoAusente, z.string().optional()),
    ADMIN_EMAIL: z.preprocess(vacioComoAusente, z.string().trim().toLowerCase().pipe(z.email()).optional()),
    ADMIN_PASSWORD: z.preprocess(vacioComoAusente, z.string().min(10).max(200).optional()),
    SEED_DEMO: flag,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production") {
      for (const nombre of ["SKIP_JWT_VERIFY", "SEED_DEMO"] as const) {
        if (env[nombre]) {
          ctx.addIssue({
            code: "custom",
            path: [nombre],
            message: `${nombre} no puede estar activo con NODE_ENV=production`,
          });
        }
      }
      if (!env.DATABASE_URL) {
        ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "es obligatoria en producción" });
      }
    }
    // PUBSUB_AUDIENCE y PUBSUB_SERVICE_ACCOUNT_EMAIL pueden faltar mientras Pedix no los confirme:
    // la app arranca igual y el webhook rechaza todo (ver server.ts).
  });

export type Config = z.infer<typeof esquema>;

/** Lee y valida las variables de entorno. Si algo falta o es inválido, la app no arranca. */
export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = esquema.safeParse(env);
  if (!r.success) {
    const detalle = r.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Configuración inválida:\n${detalle}`);
  }
  return r.data;
}
