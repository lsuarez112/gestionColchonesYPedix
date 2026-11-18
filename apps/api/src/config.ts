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
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  })
  .superRefine((env, ctx) => {
    if (env.SKIP_JWT_VERIFY && env.NODE_ENV === "production") {
      ctx.addIssue({
        code: "custom",
        path: ["SKIP_JWT_VERIFY"],
        message: "SKIP_JWT_VERIFY no puede estar activo con NODE_ENV=production",
      });
    }
    if (!env.SKIP_JWT_VERIFY) {
      for (const clave of ["PUBSUB_AUDIENCE", "PUBSUB_SERVICE_ACCOUNT_EMAIL"] as const) {
        if (!env[clave]) {
          ctx.addIssue({
            code: "custom",
            path: [clave],
            message: `${clave} es obligatoria cuando se valida el JWT`,
          });
        }
      }
    }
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
