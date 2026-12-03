import { conectarPglite } from "../src/db/client.ts";

/** Postgres embebido y en memoria, con las mismas migraciones que producción. Una base nueva por llamada. */
export const crearDbDePrueba = () => conectarPglite("memory");
