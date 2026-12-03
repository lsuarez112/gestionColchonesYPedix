import { fileURLToPath } from "node:url";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema.ts";

/** Base de datos de la app, sin atarse al driver: en producción es postgres.js y en los tests PGlite. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const carpetaMigraciones = fileURLToPath(new URL("../../migrations", import.meta.url));

/** Abre la conexión y aplica las migraciones pendientes. */
export async function conectar(databaseUrl: string): Promise<{ db: Db; cerrar: () => Promise<void> }> {
  const sql = postgres(databaseUrl, { max: 10, onnotice: () => {} });
  const db = drizzle(sql, { schema });
  await migrate(db, { migrationsFolder: carpetaMigraciones });
  return { db, cerrar: () => sql.end({ timeout: 5 }) };
}

/** Postgres embebido para desarrollar sin instalar nada. Import dinámico: en producción no está instalado. */
export async function conectarPglite(
  carpeta = fileURLToPath(new URL("../../.data", import.meta.url)),
): Promise<{ db: Db; cerrar: () => Promise<void> }> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const pg = new PGlite(carpeta === "memory" ? undefined : carpeta);
  const db = drizzle(pg, { schema });
  await migrate(db, { migrationsFolder: carpetaMigraciones });
  return { db: db as unknown as Db, cerrar: () => pg.close() };
}
