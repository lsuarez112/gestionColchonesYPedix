import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import type { Db } from "../../db/client.ts";
import {
  products,
  productVariants,
  salesOrderItems,
  salesOrders,
  stock,
  stockDocumentItems,
  stockDocuments,
  stockMovements,
} from "../../db/schema.ts";
import { ApiError, invalid } from "./http.ts";

/** De qué se habla al mover stock: el artículo, o una de sus variantes. */
export type StockKey = { sku: string; variantId?: number | null };
export type Line = StockKey & { quantity: number };

export const stockKey = ({ sku, variantId }: StockKey) => `${sku} ${variantId ?? ""}`;
const uniqueSkus = (lines: StockKey[]) => [...new Set(lines.map((l) => l.sku))];

/**
 * Bloquea los artículos hasta el fin de la transacción, siempre en el mismo orden. Ese bloqueo cubre su stock en
 * todas las tiendas, también donde todavía no hay fila. "no key update" deja pasar las claves foráneas.
 */
export async function lockProducts(tx: Db, skus: string[]) {
  const rows = await tx
    .select()
    .from(products)
    .where(inArray(products.sku, skus))
    .orderBy(asc(products.sku))
    .for("no key update");
  const found = new Map(rows.map((p) => [p.sku, p]));
  const missing = skus.filter((s) => !found.has(s));
  if (missing.length > 0) throw invalid(`No existe el artículo ${missing.join(", ")}.`);
  return found;
}

export async function insufficientStock(tx: Db, lines: StockKey[]) {
  const ids = lines.flatMap((l) => l.variantId ?? []);
  const rows = ids.length === 0 ? [] : await tx.select().from(productVariants).where(inArray(productVariants.id, ids));
  const names = new Map(rows.map((v) => [v.id, v.name]));
  const labels = lines.map((l) => (l.variantId == null ? l.sku : `${l.sku} (${names.get(l.variantId)})`));
  return new ApiError(409, "insufficient_stock", `No alcanza el stock de ${labels.join(", ")}.`);
}

/** Único lugar que cambia el físico. Cada artículo o variante va una vez en `lines`; las cantidades llevan signo. */
export async function applyMovements(
  tx: Db,
  storeId: string,
  lines: Line[],
  origin: { userId: string | null; orderId?: number; documentId?: number },
) {
  const changes = sumLines(lines).filter((l) => l.quantity !== 0);
  if (changes.length === 0) return;
  const skus = uniqueSkus(changes);
  await lockProducts(tx, skus);

  const rows = await tx
    .select()
    .from(stock)
    .where(and(eq(stock.storeId, storeId), inArray(stock.sku, skus)));
  const onHand = new Map(rows.map((r) => [stockKey(r), r.onHand]));
  const moved = changes.map(({ sku, variantId = null, quantity }) => ({
    ...origin,
    storeId,
    sku,
    variantId,
    quantity,
    balance: (onHand.get(stockKey({ sku, variantId })) ?? 0) + quantity,
  }));
  const short = moved.filter((m) => m.balance < 0);
  if (short.length > 0) throw await insufficientStock(tx, short);

  await tx
    .insert(stock)
    .values(moved.map((m) => ({ sku: m.sku, variantId: m.variantId, storeId, onHand: m.balance })))
    .onConflictDoUpdate({ target: [stock.sku, stock.storeId, stock.variantId], set: { onHand: sql`excluded.on_hand` } });
  await tx.insert(stockMovements).values(moved);
}

/** Un renglón por artículo y variante: en un pedido el mismo puede repetirse (uno bonificado y otro no). */
export function sumLines<T extends Line>(lines: T[]): T[] {
  const summed = new Map<string, T>();
  for (const l of lines) {
    const key = stockKey(l);
    summed.set(key, { ...l, quantity: (summed.get(key)?.quantity ?? 0) + l.quantity });
  }
  return [...summed.values()];
}

export const negative = (lines: Line[]) => lines.map((l) => ({ ...l, quantity: -l.quantity }));

/** Físico y reservado de los artículos dados (o de todos) en cada tienda, variante por variante. Sin filas es 0 y 0. */
export async function stockLevels(tx: Db, skus?: string[]) {
  const reserving = unionAll(
    tx
      .select({
        sku: salesOrderItems.sku,
        variantId: salesOrderItems.variantId,
        storeId: salesOrders.storeId,
        quantity: salesOrderItems.quantity,
      })
      .from(salesOrderItems)
      .innerJoin(salesOrders, eq(salesOrders.id, salesOrderItems.orderId))
      .where(
        and(
          inArray(salesOrders.status, ["pending", "confirmed"]),
          skus && inArray(salesOrderItems.sku, skus),
        ),
      ),
    tx
      .select({
        sku: stockDocumentItems.sku,
        variantId: stockDocumentItems.variantId,
        storeId: sql<string>`${stockDocuments.fromStoreId}`,
        quantity: stockDocumentItems.quantity,
      })
      .from(stockDocumentItems)
      .innerJoin(stockDocuments, eq(stockDocuments.id, stockDocumentItems.documentId))
      .where(
        and(
          // Solo los traslados pasan por "pending".
          eq(stockDocuments.status, "pending"),
          skus && inArray(stockDocumentItems.sku, skus),
        ),
      ),
  ).as("reserving");
  const reserved = await tx
    .select({
      sku: reserving.sku,
      variantId: reserving.variantId,
      storeId: reserving.storeId,
      reserved: sql<number>`sum(${reserving.quantity})::int`,
    })
    .from(reserving)
    .groupBy(reserving.sku, reserving.variantId, reserving.storeId);
  const physical = await tx
    .select()
    .from(stock)
    .where(skus && inArray(stock.sku, skus));

  const key = (line: StockKey, storeId: string) => `${stockKey(line)} ${storeId}`;
  const onHandBy = new Map(physical.map((r) => [key(r, r.storeId), r.onHand]));
  const reservedBy = new Map(reserved.map((r) => [key(r, r.storeId), r.reserved]));
  return (line: StockKey, storeId: string) => {
    const onHand = onHandBy.get(key(line, storeId)) ?? 0;
    const reserved = reservedBy.get(key(line, storeId)) ?? 0;
    return { onHand, reserved, available: onHand - reserved };
  };
}
