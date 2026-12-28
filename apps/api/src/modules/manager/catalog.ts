import { and, asc, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { categories, products, salesOrders, sellers, sellerStores, stockDocuments, stores, users } from "../../db/schema.ts";
import { importPending } from "../pedix/inbox.ts";
import { adoptOrders, cancelUnshipped } from "./orders.ts";
import { arrangePhotos, MAX_PHOTOS, photoIds } from "./photos.ts";
import { ApiError, idParam, name, notFound, optionalText, parse, price, sku, slugId, slugify } from "./http.ts";
import { assertCan, can, sellerScope } from "./permissions.ts";
import { stockLevels } from "./stock.ts";
import { arrangeVariants, changesPrices, variantList, variantsOf } from "./variants.ts";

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

const inUse = (message: string) => new ApiError(409, "in_use", message);

/** Solo si nunca se usó: los pedidos y documentos guardan de qué tienda fueron. */
const deleteStore = (db: Db, id: string) =>
  db.transaction(async (tx) => {
    // Bloqueada: un pedido o documento simultáneo espera, y después ya no la encuentra.
    const [store] = await tx.select().from(stores).where(eq(stores.id, id)).for("update");
    if (!store) throw notFound("esa tienda");
    const [order] = await tx.select({ id: salesOrders.id }).from(salesOrders).where(eq(salesOrders.storeId, id)).limit(1);
    const [document] = await tx
      .select({ id: stockDocuments.id })
      .from(stockDocuments)
      .where(or(eq(stockDocuments.fromStoreId, id), eq(stockDocuments.toStoreId, id)))
      .limit(1);
    if (order || document) {
      throw inUse(`${store.name} ya tiene pedidos o documentos de stock y no se puede borrar. Desactivala para que no se ofrezca más.`);
    }

    const assigned = await tx
      .select({ sellerId: sellerStores.sellerId, name: sellers.name, storeId: sellerStores.storeId })
      .from(sellerStores)
      .innerJoin(sellers, eq(sellers.id, sellerStores.sellerId))
      .where(
        inArray(sellerStores.sellerId, tx.select({ id: sellerStores.sellerId }).from(sellerStores).where(eq(sellerStores.storeId, id))),
      );
    const orphans = [...Map.groupBy(assigned, (a) => a.sellerId).values()].filter((rows) => rows.length === 1).map(([row]) => row!.name);
    if (orphans.length > 0) throw inUse(`Es la única tienda de ${orphans.join(", ")}. Antes de borrarla, asignale otra.`);

    await tx.delete(sellerStores).where(eq(sellerStores.storeId, id));
    await tx.delete(stores).where(eq(stores.id, id));
  });

// --- Vendedores ---

const sellerBody = z.object({
  name,
  publicName: text(120),
  zone: text(120),
  contactName: text(120),
  phone: text(40),
  series: z.number().int().min(1).max(5).optional(),
  /** Color propio. null: el de `series`. */
  color: z.string().toLowerCase().regex(/^#[0-9a-f]{6}$/, "El color va como #rrggbb.").nullish(),
  storeUrl: link,
  adminUrl: link,
  /** Cuenta de Pedix. Vacío: no recibe pedidos del webhook. */
  pedixEstablishmentId: optionalText(200),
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

/** Cada cuenta de Pedix va a un solo vendedor: si no, no se sabría de quién es el pedido. */
async function checkAccount(tx: Db, account: string | null | undefined, ownId?: string) {
  if (!account) return;
  const [taken] = await tx
    .select({ name: sellers.name })
    .from(sellers)
    .where(and(eq(sellers.pedixEstablishmentId, account), ownId === undefined ? undefined : ne(sellers.id, ownId)));
  if (taken) throw new ApiError(409, "account_taken", `Esa cuenta de Pedix ya es de ${taken.name}.`);
}

const assignStores = (tx: Db, sellerId: string, storeIds: string[]) =>
  tx.insert(sellerStores).values(storeIds.map((storeId, position) => ({ sellerId, storeId, position })));

export const createSeller = (db: Db, { storeIds, ...input }: z.output<typeof sellerBody>) =>
  db.transaction(async (tx) => {
    const id = slugify(input.name);
    await checkAccount(tx, input.pedixEstablishmentId);
    await tx.insert(sellers).values({ ...input, id });
    await assignStores(tx, id, storeIds);
    return (await listSellers(tx, id))[0]!;
  });

/** Solo si no vendió nada: los pedidos guardan de qué vendedor fueron. Sus tiendas asignadas se van con él. */
const deleteSeller = (db: Db, id: string) =>
  db.transaction(async (tx) => {
    const [seller] = await tx.select().from(sellers).where(eq(sellers.id, id)).for("update");
    if (!seller) throw notFound("ese vendedor");
    const [order] = await tx.select({ id: salesOrders.id }).from(salesOrders).where(eq(salesOrders.sellerId, id)).limit(1);
    if (order) throw inUse(`${seller.name} ya tiene pedidos y no se puede borrar. Desactivalo: no recibe más y su historial queda.`);
    const [user] = await tx.select({ name: users.name }).from(users).where(eq(users.sellerId, id)).limit(1);
    if (user) throw inUse(`${user.name} solo ve los pedidos de ${seller.name}. Cambiale el vendedor en Usuarios antes de borrarlo.`);
    await tx.delete(sellers).where(eq(sellers.id, id));
  });

// --- Categorías ---

const categoryBody = z.object({ name: name.max(60) });

export async function createCategory(db: Db, input: z.output<typeof categoryBody>) {
  const [category] = await db.insert(categories).values(input).returning();
  return category!;
}

// --- Artículos ---

const productBody = z.object({
  sku,
  name,
  // Sin permiso de precios se da de alta en 0 y otro le pone el precio.
  price: price.optional(),
  // En mayúsculas, igual que el SKU: el lector no las distingue.
  barcode: optionalText(80).transform((v) => v?.toUpperCase() ?? v),
  minStock: z.number().int().min(0).max(100_000).optional(),
  description: text(2000),
  categoryId: z.number().int().positive().nullish(),
  /** Versiones que se eligen al vender; comparten el código y cada una tiene su stock. */
  variants: variantList.optional(),
});
const productChanges = productBody
  .omit({ sku: true })
  .extend({
    active: z.boolean(),
    /** Las que quedan, en orden: la primera es la portada. Las nuevas se suben aparte. */
    photos: z.array(z.uuid()).max(MAX_PHOTOS).refine((ids) => new Set(ids).size === ids.length, "Cada foto puede estar una sola vez."),
  })
  .partial();

async function listProducts(db: Db, onlySku?: string) {
  const rows = await db
    .select()
    .from(products)
    .where(onlySku === undefined ? undefined : eq(products.sku, onlySku))
    .orderBy(asc(products.name));
  const storeIds = await db.select({ id: stores.id }).from(stores).orderBy(asc(stores.name));
  const levels = await stockLevels(db, onlySku === undefined ? undefined : [onlySku]);
  const photos = await photoIds(db, onlySku);
  const variants = await variantsOf(db, onlySku);
  return rows.map((p) => ({
    ...p,
    photos: photos(p.sku),
    ...stockByVariant(variants(p.sku), (variantId) =>
      storeIds.map(({ id: storeId }) => {
        const { onHand, reserved } = levels({ sku: p.sku, variantId }, storeId);
        return { storeId, onHand, reserved };
      }),
    ),
  }));
}

type StoreStock = { storeId: string; onHand: number; reserved: number };
/** Cada variante con su stock, y el del artículo, que es la suma (más lo que no se repartió entre ellas). */
function stockByVariant<V extends { id: number }>(list: V[], stockOf: (variantId: number | null) => StoreStock[]) {
  const variants = list.map((v) => ({ ...v, stock: stockOf(v.id) }));
  const stock = stockOf(null).map((own, i) =>
    variants.reduce(
      (sum, v) => ({ ...sum, onHand: sum.onHand + v.stock[i]!.onHand, reserved: sum.reserved + v.stock[i]!.reserved }),
      own,
    ),
  );
  return { variants, stock };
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

export const createProduct = (db: Db, { variants, ...input }: z.output<typeof productBody>) =>
  db.transaction(async (tx) => {
    await checkCodes(tx, input.sku, input.barcode);
    const [created] = await tx
      .insert(products)
      .values({ ...input, price: input.price ?? 0 })
      .onConflictDoNothing()
      .returning();
    if (!created) throw new ApiError(409, "sku_taken", `Ya existe el artículo ${input.sku}.`);
    if (variants) await arrangeVariants(tx, input.sku, variants);
    return (await listProducts(tx, input.sku))[0]!;
  });

/** El precio de lista lo ve quien tiene Precios, y quien vende (lo necesita para armar el pedido). */
function withPrices<T extends { price: number; variants: { price: number | null }[] }>(req: FastifyRequest, rows: T[]) {
  if (can(req.user, "prices", "view") || can(req.user, "orders", "edit")) return rows;
  return rows.map((p) => ({ ...p, price: null, variants: p.variants.map((v) => ({ ...v, price: null })) }));
}

export function catalogRoutes(app: FastifyInstance, db: Db) {
  const admin = { config: { admin: true } };
  const sellersEdit = { config: { can: [["sellers", "edit"]] } } as const;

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
  app.delete("/stores/:id", admin, async (req, reply) => {
    await deleteStore(db, parse(slugParam, req.params).id);
    return reply.code(204).send();
  });

  /** Con un vendedor asignado no hay otros: ni verlos ni tocarlos. */
  const assertSeller = (req: FastifyRequest, id?: string) => {
    const own = sellerScope(req.user);
    if (own !== null && own.sellerId !== id) throw id === undefined ? new ApiError(403, "forbidden", "Tu usuario trabaja con un solo vendedor.") : notFound("ese vendedor");
  };
  app.get("/sellers", (req) => listSellers(db, sellerScope(req.user)?.sellerId));
  /** Lo que ya había llegado de esa cuenta: los que entraron sin vendedor y los que esperan en la bandeja. */
  const linkAccount = async (sellerId: string, account: string) => {
    await adoptOrders(db, sellerId, account);
    await importPending(db, account);
  };
  app.post("/sellers", sellersEdit, async (req) => {
    assertSeller(req);
    const seller = await createSeller(db, parse(sellerBody, req.body));
    if (seller.pedixEstablishmentId) await linkAccount(seller.id, seller.pedixEstablishmentId);
    return seller;
  });
  app.patch("/sellers/:id", sellersEdit, async (req) => {
    const { id } = parse(slugParam, req.params);
    assertSeller(req, id);
    const { storeIds, ...changes } = parse(sellerBody.extend({ active: z.boolean() }).partial(), req.body);
    const seller = await db.transaction(async (tx) => {
      const [before] = await tx.select({ active: sellers.active }).from(sellers).where(eq(sellers.id, id)).for("update");
      const deactivated = changes.active === false && before?.active === true;
      // Cancela pedidos: pide también ese permiso.
      if (deactivated) assertCan(req.user, ["cancel", "edit"]);
      await checkAccount(tx, changes.pedixEstablishmentId, id);
      const updated = await tx.update(sellers).set({ id, ...changes }).where(eq(sellers.id, id)).returning();
      if (updated.length === 0) throw notFound("ese vendedor");
      if (storeIds) {
        await tx.delete(sellerStores).where(eq(sellerStores.sellerId, id));
        await assignStores(tx, id, storeIds);
      }
      const cancelledOrders = deactivated ? await cancelUnshipped(tx, id) : 0;
      return { ...(await listSellers(tx, id))[0]!, cancelledOrders };
    });
    // Los pedidos que esperaban esta cuenta, o que el vendedor volviera, entran ahora.
    if (seller.pedixEstablishmentId && seller.active && (changes.pedixEstablishmentId || changes.active)) {
      await linkAccount(id, seller.pedixEstablishmentId);
    }
    return seller;
  });
  app.delete("/sellers/:id", sellersEdit, async (req, reply) => {
    const { id } = parse(slugParam, req.params);
    assertSeller(req, id);
    await deleteSeller(db, id);
    return reply.code(204).send();
  });

  const stockEdit = { config: { can: [["stock", "edit"]] } } as const;
  app.get("/categories", () => db.select().from(categories).orderBy(asc(categories.name)));
  app.post("/categories", stockEdit, (req) => createCategory(db, parse(categoryBody, req.body)));
  app.patch("/categories/:id", stockEdit, async (req) => {
    const { id } = parse(idParam, req.params);
    const [category] = await db.update(categories).set(parse(categoryBody, req.body)).where(eq(categories.id, id)).returning();
    if (!category) throw notFound("esa categoría");
    return category;
  });
  app.delete("/categories/:id", stockEdit, async (req, reply) => {
    const deleted = await db.delete(categories).where(eq(categories.id, parse(idParam, req.params).id)).returning();
    if (deleted.length === 0) throw notFound("esa categoría");
    return reply.code(204).send();
  });

  app.get("/products", async (req) => withPrices(req, await listProducts(db)));
  app.post("/products", stockEdit, async (req) => {
    const input = parse(productBody, req.body);
    if (input.price !== undefined || input.variants?.some((v) => v.price != null)) assertCan(req.user, ["prices", "edit"]);
    const product = await createProduct(db, input);
    // Un pedido de Pedix pudo estar esperando este artículo.
    await importPending(db);
    return withPrices(req, [product])[0];
  });
  app.patch("/products/:sku", async (req) => {
    const params = parse(z.object({ sku }), req.params);
    const { price: newPrice, photos, variants, ...changes } = parse(productChanges, req.body);
    // El precio lo cambia Precios; el resto del artículo, Stock.
    if (newPrice !== undefined || (variants && (await changesPrices(db, params.sku, variants)))) assertCan(req.user, ["prices", "edit"]);
    if (Object.keys(changes).length > 0 || photos || variants || newPrice === undefined) assertCan(req.user, ["stock", "edit"]);
    const product = await db.transaction(async (tx) => {
      if (changes.barcode) await checkCodes(tx, params.sku, changes.barcode);
      const updated = await tx
        .update(products)
        .set({ ...params, ...changes, price: newPrice })
        .where(eq(products.sku, params.sku))
        .returning();
      if (updated.length === 0) throw notFound("ese artículo");
      if (photos) await arrangePhotos(tx, params.sku, photos);
      if (variants) await arrangeVariants(tx, params.sku, variants);
      return (await listProducts(tx, params.sku))[0]!;
    });
    return withPrices(req, [product])[0];
  });
}
