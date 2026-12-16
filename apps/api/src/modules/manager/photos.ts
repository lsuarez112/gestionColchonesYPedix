import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { productPhotos, products } from "../../db/schema.ts";
import { ApiError, invalid, notFound, parse, sku } from "./http.ts";

export const MAX_PHOTOS = 3;
/** El front las achica a unos 100 KB; el margen es para fotos con mucho detalle. */
const MAX_BYTES = 2 * 1024 * 1024;

/** Qué imagen es según sus primeros bytes: lo que declara el cliente no alcanza para volver a servirla. */
function imageType(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Fotos de cada artículo en orden, sin los bytes. */
export async function photoIds(db: Db, onlySku?: string) {
  const rows = await db
    .select({ id: productPhotos.id, sku: productPhotos.sku })
    .from(productPhotos)
    .where(onlySku === undefined ? undefined : eq(productPhotos.sku, onlySku))
    .orderBy(asc(productPhotos.position));
  const bySku = Map.groupBy(rows, (p) => p.sku);
  return (sku: string) => bySku.get(sku)?.map((p) => p.id) ?? [];
}

/** Deja esas fotos, en ese orden, y borra las demás. El artículo ya viene bloqueado. */
export async function arrangePhotos(tx: Db, ofSku: string, ids: string[]) {
  const own = eq(productPhotos.sku, ofSku);
  await tx.delete(productPhotos).where(ids.length ? and(own, notInArray(productPhotos.id, ids)) : own);
  const left = ids.length ? await tx.select({ id: productPhotos.id }).from(productPhotos).where(and(own, inArray(productPhotos.id, ids))) : [];
  if (left.length < ids.length) throw new ApiError(409, "photos_changed", "Otra persona cambió las fotos. Cerrá y volvé a abrir el artículo.");
  for (const [position, id] of ids.entries()) await tx.update(productPhotos).set({ position }).where(eq(productPhotos.id, id));
}

export function photoRoutes(app: FastifyInstance, db: Db) {
  app.addContentTypeParser(["image/jpeg", "image/webp"], { parseAs: "buffer" }, (_req, body, done) => done(null, body));

  // El límite de tamaño sube solo acá, y la sesión se valida antes de leer el cuerpo.
  app.post("/products/:sku/photos", { bodyLimit: MAX_BYTES, config: { can: [["stock", "edit"]] } }, async (req) => {
    const params = parse(z.object({ sku }), req.params);
    const data = req.body;
    const type = Buffer.isBuffer(data) ? imageType(data) : null;
    if (!type) throw invalid("La foto tiene que ser JPG o WebP.");
    return db.transaction(async (tx) => {
      const [product] = await tx.select({ sku: products.sku }).from(products).where(eq(products.sku, params.sku)).for("update");
      if (!product) throw notFound("ese artículo");
      const current = await tx
        .select({ position: productPhotos.position })
        .from(productPhotos)
        .where(eq(productPhotos.sku, product.sku))
        .orderBy(asc(productPhotos.position));
      if (current.length >= MAX_PHOTOS) throw new ApiError(409, "too_many_photos", `Cada artículo lleva hasta ${MAX_PHOTOS} fotos.`);
      const [photo] = await tx
        .insert(productPhotos)
        .values({ sku: product.sku, position: (current.at(-1)?.position ?? -1) + 1, type, data: data as Buffer })
        .returning({ id: productPhotos.id });
      return photo!;
    });
  });

  app.get("/photos/:id", { logLevel: "warn" }, async (req, reply) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    const [photo] = await db.select({ type: productPhotos.type, data: productPhotos.data }).from(productPhotos).where(eq(productPhotos.id, id));
    if (!photo) throw notFound("esa foto");
    return reply
      .header("content-type", photo.type)
      .header("x-content-type-options", "nosniff")
      // Una foto nunca cambia: reemplazarla crea otra, con otro id.
      .header("cache-control", "private, max-age=31536000, immutable")
      .send(Buffer.from(photo.data));
  });
}
