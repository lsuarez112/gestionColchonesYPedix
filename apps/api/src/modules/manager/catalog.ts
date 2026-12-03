import { and, asc, eq, ne, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { products, sellers, sellerStores, stores } from "../../db/schema.ts";
import { ApiError, name, notFound, optionalText, parse, price, sku, slugId, slugify } from "./http.ts";
import { stockLevels } from "./stock.ts";

const text = (max: number) => z.string().trim().max(max).optional();
// El front los usa como enlaces: solo http(s).
const link = z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(500)]).optional();
const slugParam = z.object({ id: slugId });

// --- Tiendas ---

const storeBody = z.object({ name, address: text(300), active: z.boolean().optional() });

export async function createStore(db: Db, input: z.output<typeof storeBody>) {
  const [store] = await db
    .insert(stores)
    .values({ ...input, id: slugify(input.name) })
    .returning();
  return store!;
}

// --- Vendedores ---

const sellerBody = z.object({
  name,
  zone: text(120),
  contactName: text(120),
  phone: text(40),
  series: z.number().int().min(1).max(5).optional(),
  storeUrl: link,
  adminUrl: link,
  storeIds: z
    .array(slugId)
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, "Cada tienda puede estar una sola vez."),
});

async function listSellers(db: Db, id?: string) {
  const rows = await db
    .select()
    .from(sellers)
    .where(id === undefined ? undefined : eq(sellers.id, id))
    .orderBy(asc(sellers.name));
  const assigned = await db.select().from(sellerStores).orderBy(asc(sellerStores.position));
  return rows.map((s) => ({
    ...s,
    storeIds: assigned.filter((a) => a.sellerId === s.id).map((a) => a.storeId),
    // Fijos hasta vincular Pedix.
    connection: "ok" as const,
    minutesSinceRead: 0,
  }));
}

const assignStores = (tx: Db, sellerId: string, storeIds: string[]) =>
  tx.insert(sellerStores).values(storeIds.map((storeId, position) => ({ sellerId, storeId, position })));

export const createSeller = (db: Db, { storeIds, ...input }: z.output<typeof sellerBody>) =>
  db.transaction(async (tx) => {
    const id = slugify(input.name);
    await tx.insert(sellers).values({ ...input, id });
    await assignStores(tx, id, storeIds);
    return (await listSellers(tx, id))[0]!;
  });

// --- Artículos ---

const productBody = z.object({
  sku,
  name,
  price,
  // En mayúsculas, igual que el SKU: el lector no las distingue.
  barcode: optionalText(80).transform((v) => v?.toUpperCase() ?? v),
  minStock: z.number().int().min(0).max(100_000).optional(),
});
const productChanges = productBody.omit({ sku: true }).extend({ active: z.boolean() }).partial();

async function listProducts(db: Db, onlySku?: string) {
  const rows = await db
    .select()
    .from(products)
    .where(onlySku === undefined ? undefined : eq(products.sku, onlySku))
    .orderBy(asc(products.name));
  const storeIds = await db.select({ id: stores.id }).from(stores).orderBy(asc(stores.name));
  const levels = await stockLevels(db, onlySku === undefined ? undefined : [onlySku]);
  return rows.map((p) => ({
    ...p,
    stock: storeIds.map(({ id: storeId }) => {
      const { onHand, reserved } = levels(p.sku, storeId);
      return { storeId, onHand, reserved };
    }),
  }));
}

/** Un código identifica un solo artículo, sea SKU o código de fábrica. */
async function checkCodes(tx: Db, ownSku: string, barcode: string | null | undefined) {
  // El cruce entre las dos columnas no lo cubre un índice único: las altas y cambios van de a uno.
  await tx.select({ lock: sql`pg_advisory_xact_lock(1)::text` }).from(sql`generate_series(1, 1)`);
  const [taken] = await tx
    .select({ sku: products.sku })
    .from(products)
    .where(
      and(
        ne(products.sku, ownSku),
        or(eq(products.barcode, ownSku), barcode ? or(eq(products.sku, barcode), eq(products.barcode, barcode)) : undefined),
      ),
    )
    .limit(1);
  if (taken) throw new ApiError(409, "code_taken", `Ese código ya es del artículo ${taken.sku}.`);
}

export const createProduct = (db: Db, input: z.output<typeof productBody>) =>
  db.transaction(async (tx) => {
    await checkCodes(tx, input.sku, input.barcode);
    const [created] = await tx.insert(products).values(input).onConflictDoNothing().returning();
    if (!created) throw new ApiError(409, "sku_taken", `Ya existe el artículo ${input.sku}.`);
    return (await listProducts(tx, input.sku))[0]!;
  });

export function catalogRoutes(app: FastifyInstance, db: Db) {
  const admin = { config: { admin: true } };

  app.get("/stores", () => db.select().from(stores).orderBy(asc(stores.name)));
  app.post("/stores", admin, (req) => createStore(db, parse(storeBody, req.body)));
  app.patch("/stores/:id", admin, async (req) => {
    const { id } = parse(slugParam, req.params);
    // `id` a su mismo valor: un cuerpo vacío no es un error. Igual en los de abajo.
    const [store] = await db
      .update(stores)
      .set({ id, ...parse(storeBody.partial(), req.body) })
      .where(eq(stores.id, id))
      .returning();
    if (!store) throw notFound("esa tienda");
    return store;
  });

  app.get("/sellers", () => listSellers(db));
  app.post("/sellers", admin, (req) => createSeller(db, parse(sellerBody, req.body)));
  app.patch("/sellers/:id", admin, (req) => {
    const { id } = parse(slugParam, req.params);
    const { storeIds, ...changes } = parse(sellerBody.partial(), req.body);
    return db.transaction(async (tx) => {
      const updated = await tx.update(sellers).set({ id, ...changes }).where(eq(sellers.id, id)).returning();
      if (updated.length === 0) throw notFound("ese vendedor");
      if (storeIds) {
        await tx.delete(sellerStores).where(eq(sellerStores.sellerId, id));
        await assignStores(tx, id, storeIds);
      }
      return (await listSellers(tx, id))[0];
    });
  });

  app.get("/products", () => listProducts(db));
  app.post("/products", (req) => createProduct(db, parse(productBody, req.body)));
  app.patch("/products/:sku", (req) => {
    const params = parse(z.object({ sku }), req.params);
    const changes = parse(productChanges, req.body);
    return db.transaction(async (tx) => {
      if (changes.barcode) await checkCodes(tx, params.sku, changes.barcode);
      const updated = await tx
        .update(products)
        .set({ ...params, ...changes })
        .where(eq(products.sku, params.sku))
        .returning();
      if (updated.length === 0) throw notFound("ese artículo");
      return (await listProducts(tx, params.sku))[0];
    });
  });
}
