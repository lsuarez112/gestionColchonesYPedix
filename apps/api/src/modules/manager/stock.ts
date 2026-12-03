import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import type { Db } from "../../db/client.ts";
import {
  products,
  salesOrderItems,
  salesOrders,
  stock,
  stockDocumentItems,
  stockDocuments,
  stockMovements,
} from "../../db/schema.ts";
import { ApiError, invalid } from "./http.ts";

export type Line = { sku: string; quantity: number };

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

export const insufficientStock = (skus: string[]) =>
  new ApiError(409, "insufficient_stock", `No alcanza el stock de ${skus.join(", ")}.`);

/** Único lugar que cambia el físico. Los artículos no se repiten en `lines`; las cantidades llevan signo. */
export async function applyMovements(
  tx: Db,
  storeId: string,
  lines: Line[],
  origin: { userId: string | null; orderId?: number; documentId?: number },
) {
  const changes = lines.filter((l) => l.quantity !== 0);
  if (changes.length === 0) return;
  const skus = changes.map((l) => l.sku);
  await lockProducts(tx, skus);

  const rows = await tx
    .select()
    .from(stock)
    .where(and(eq(stock.storeId, storeId), inArray(stock.sku, skus)));
  const onHand = new Map(rows.map((r) => [r.sku, r.onHand]));
  const moved = changes.map((l) => ({ ...origin, storeId, ...l, balance: (onHand.get(l.sku) ?? 0) + l.quantity }));
  const short = moved.filter((m) => m.balance < 0);
  if (short.length > 0) throw insufficientStock(short.map((m) => m.sku));

  await tx
    .insert(stock)
    .values(moved.map((m) => ({ sku: m.sku, storeId, onHand: m.balance })))
    .onConflictDoUpdate({ target: [stock.sku, stock.storeId], set: { onHand: sql`excluded.on_hand` } });
  await tx.insert(stockMovements).values(moved);
}

export const negative = (lines: Line[]) => lines.map(({ sku, quantity }) => ({ sku, quantity: -quantity }));

/** Físico y reservado de los artículos dados (o de todos) en cada tienda. Sin filas es 0 y 0. */
export async function stockLevels(tx: Db, skus?: string[]) {
  const reserving = unionAll(
    tx
      .select({ sku: salesOrderItems.sku, storeId: salesOrders.storeId, quantity: salesOrderItems.quantity })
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
      storeId: reserving.storeId,
      reserved: sql<number>`sum(${reserving.quantity})::int`,
    })
    .from(reserving)
    .groupBy(reserving.sku, reserving.storeId);
  const physical = await tx
    .select()
    .from(stock)
    .where(skus && inArray(stock.sku, skus));

  const key = (sku: string, storeId: string) => `${sku} ${storeId}`;
  const onHandBy = new Map(physical.map((r) => [key(r.sku, r.storeId), r.onHand]));
  const reservedBy = new Map(reserved.map((r) => [key(r.sku, r.storeId), r.reserved]));
  return (sku: string, storeId: string) => {
    const onHand = onHandBy.get(key(sku, storeId)) ?? 0;
    const reserved = reservedBy.get(key(sku, storeId)) ?? 0;
    return { onHand, reserved, available: onHand - reserved };
  };
}
