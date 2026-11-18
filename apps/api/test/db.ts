import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { carpetaMigraciones, type Db } from "../src/db/client.ts";
import * as schema from "../src/db/schema.ts";

/** Postgres embebido y en memoria, con las mismas migraciones que producción. Una base nueva por test. */
export async function crearDbDePrueba(): Promise<{ db: Db; cerrar: () => Promise<void> }> {
  const pg = new PGlite();
  const db = drizzle(pg, { schema });
  await migrate(db, { migrationsFolder: carpetaMigraciones });
  return { db: db as unknown as Db, cerrar: () => pg.close() };
}
