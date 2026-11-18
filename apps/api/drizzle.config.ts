import { defineConfig } from "drizzle-kit";

// Solo se usa para generar migraciones a partir del esquema: `pnpm db:generate`.
// Las migraciones se aplican al arrancar la API (ver src/db/client.ts).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./migrations",
});
