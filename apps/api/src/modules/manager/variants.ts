// Variantes de un artículo: comparten su SKU, y cada una tiene su stock (schema.ts, productVariants).
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { productVariants, salesOrderItems, stockDocumentItems, stockMovements } from "../../db/schema.ts";
import { ApiError, invalid, price } from "./http.ts";

export const MAX_VARIANTS = 30;

/** La lista entera, en orden. Con `id`, una que ya existe; sin, una nueva. Las que faltan se borran. */
export const variantList = z
  .array(
    z.object({
      id: z.number().int().positive().optional(),
      name: z.string().trim().min(1).max(80),
      /** null: el del artículo. Sin mandarlo, queda el que tenía (quien no ve precios no lo conoce). */
      price: price.nullish(),
      active: z.boolean().default(true),
    }),
  )
  .max(MAX_VARIANTS)
  .refine((all) => new Set(all.map((v) => v.name.toLowerCase())).size === all.length, "Cada variante necesita un nombre distinto.")
  .refine((all) => {
    const ids = all.flatMap((v) => v.id ?? []);
    return new Set(ids).size === ids.length;
  }, "Cada variante puede estar una sola vez.");

/** Las variantes de cada artículo (o de uno), en orden. */
export async function variantsOf(db: Db, onlySku?: string) {
  const rows = await db
    .select()
    .from(productVariants)
    .where(onlySku === undefined ? undefined : eq(productVariants.sku, onlySku))
    .orderBy(asc(productVariants.position));
  const bySku = Map.groupBy(rows, (v) => v.sku);
  return (sku: string) => (bySku.get(sku) ?? []).map(({ id, name, price, active }) => ({ id, name, price, active }));
}

/** Si la lista cambia algún precio: eso pide permiso de Precios, aunque el resto sea de Stock. */
export async function changesPrices(db: Db, sku: string, list: z.output<typeof variantList>) {
  const current = new Map((await db.select().from(productVariants).where(eq(productVariants.sku, sku))).map((v) => [v.id, v.price]));
  return list.some((v) => v.price !== undefined && (v.id === undefined ? v.price !== null : current.get(v.id) !== v.price));
}

/** Deja las variantes del artículo como dice `list`. Una con pedidos o stock no se borra: se desactiva. */
export async function arrangeVariants(tx: Db, sku: string, list: z.output<typeof variantList>) {
  const current = await tx.select().from(productVariants).where(eq(productVariants.sku, sku)).for("update");
  const foreign = list.find((v) => v.id !== undefined && !current.some((c) => c.id === v.id));
  if (foreign) throw new ApiError(409, "variants_changed", "Otra persona cambió las variantes. Volvé a abrir el artículo.");

  const kept = list.flatMap((v) => v.id ?? []);
  const removed = current.filter((c) => !kept.includes(c.id));
  if (removed.length > 0) {
    const ids = removed.map((r) => r.id);
    const used = new Set<number | null>();
    for (const table of [salesOrderItems, stockDocumentItems, stockMovements]) {
      const rows = await tx.selectDistinct({ id: table.variantId }).from(table).where(inArray(table.variantId, ids));
      for (const { id } of rows) used.add(id);
    }
    if (used.size > 0) {
      const names = removed.filter((r) => used.has(r.id)).map((r) => r.name);
      throw new ApiError(409, "variant_in_use", `${names.join(", ")} ya tiene pedidos o movimientos de stock y no se puede borrar. Desactivala para que no se ofrezca más.`);
    }
    await tx.delete(productVariants).where(inArray(productVariants.id, removed.map((r) => r.id)));
  }

  // Primero se aparta el nombre de las que quedan (con un espacio adelante, que un nombre real no tiene): así dos
  // variantes pueden intercambiar nombres sin chocar.
  for (const v of list) if (v.id !== undefined) await tx.update(productVariants).set({ name: ` ${v.id}` }).where(eq(productVariants.id, v.id));
  for (const [position, v] of list.entries()) {
    const values = { name: v.name, active: v.active, position, ...(v.price !== undefined && { price: v.price }) };
    if (v.id === undefined) await tx.insert(productVariants).values({ ...values, sku });
    else await tx.update(productVariants).set(values).where(eq(productVariants.id, v.id));
  }
}

/** Las variantes que nombran los renglones, comprobando que cada una sea de su artículo. */
export async function lineVariants(tx: Db, lines: { sku: string; variantId?: number | null }[]) {
  const ids = [...new Set(lines.flatMap((l) => l.variantId ?? []))];
  const rows = ids.length === 0 ? [] : await tx.select().from(productVariants).where(inArray(productVariants.id, ids));
  const found = new Map(rows.map((v) => [v.id, v]));
  for (const l of lines) {
    if (l.variantId == null) continue;
    if (found.get(l.variantId)?.sku !== l.sku) throw invalid(`El artículo ${l.sku} no tiene esa variante.`);
  }
  return found;
}

/** De los artículos dados, los que tienen variantes a la venta: su stock nuevo tiene que decir de cuál es. */
export async function withActiveVariants(tx: Db, skus: string[]) {
  const rows = await tx
    .selectDistinct({ sku: productVariants.sku })
    .from(productVariants)
    .where(and(eq(productVariants.active, true), inArray(productVariants.sku, skus)));
  return new Set(rows.map((r) => r.sku));
}
