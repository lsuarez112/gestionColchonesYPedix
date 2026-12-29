import { and, asc, desc, eq, getTableColumns, gte, notInArray, or, type SQL } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { products, productVariants, salesOrders, stockDocumentItems, stockDocuments, stockMovements } from "../../db/schema.ts";
import { ApiError, daysAgo, idParam, invalid, lines, notFound, optionalText, padNumber, parse, sku, slugId } from "./http.ts";
import { inScope, sellerScope } from "./permissions.ts";
import { applyMovements, insufficientStock, lockProducts, negative, stockLevels } from "./stock.ts";
import { lineVariants, withActiveVariants } from "./variants.ts";

const PREFIX = { entry: "ING", exit: "SAL", count: "CON", transfer: "TRA" };

/** `variantId`: de qué variante es el stock, si el artículo tiene. */
const variant = { variantId: z.number().int().positive().nullish().transform((v) => v ?? null) };
const common = { requestId: z.uuid(), notes: optionalText(2000), items: lines(variant) };
const newDocument = z.discriminatedUnion("type", [
  z.object({ ...common, type: z.literal("entry"), toStoreId: slugId }),
  z.object({ ...common, type: z.literal("exit"), fromStoreId: slugId }),
  z.object({ ...common, type: z.literal("count"), toStoreId: slugId, items: lines(variant, 0) }),
  z
    .object({
      ...common,
      type: z.literal("transfer"),
      fromStoreId: slugId,
      toStoreId: slugId,
      orderId: z.number().int().positive().nullish(),
    })
    .refine((d) => d.fromStoreId !== d.toStoreId, "El origen y el destino tienen que ser tiendas distintas."),
]);
const statusBody = z.object({ status: z.enum(["in_transit", "done", "cancelled"]) });
const movementsQuery = z.object({ sku: z.union([z.literal(""), sku]), storeId: z.string().max(80) }).partial();

async function listDocuments(db: Db, where: SQL | undefined) {
  const rows = await db
    .select()
    .from(stockDocuments)
    .where(where)
    .orderBy(desc(stockDocuments.createdAt), desc(stockDocuments.id));
  const itemRows = await db
    .select({ ...getTableColumns(stockDocumentItems), name: products.name, variant: productVariants.name })
    .from(stockDocumentItems)
    .innerJoin(stockDocuments, eq(stockDocuments.id, stockDocumentItems.documentId))
    .innerJoin(products, eq(products.sku, stockDocumentItems.sku))
    .leftJoin(productVariants, eq(productVariants.id, stockDocumentItems.variantId))
    .where(where)
    .orderBy(asc(stockDocumentItems.sku), asc(productVariants.position));
  const itemsOf = Map.groupBy(itemRows, (i) => i.documentId);
  return rows.map(({ requestId: _r, ...document }) => ({
    ...document,
    number: `${PREFIX[document.type]}-${padNumber(document.id)}`,
    items: (itemsOf.get(document.id) ?? []).map(({ documentId: _d, ...item }) => ({ ...item, variant: item.variant ?? "" })),
  }));
}

const getDocument = async (db: Db, id: number) => (await listDocuments(db, eq(stockDocuments.id, id)))[0]!;

export const createDocument = (db: Db, { items, ...input }: z.output<typeof newDocument>, userId: string) =>
  db.transaction(async (tx) => {
    // Bloquear primero: dos salidas no usan el mismo disponible, y un reintento simultáneo encuentra lo ya creado.
    const skus = [...new Set(items.map((i) => i.sku))];
    await lockProducts(tx, skus);
    const [existing] = await tx
      .select({ id: stockDocuments.id })
      .from(stockDocuments)
      .where(eq(stockDocuments.requestId, input.requestId));
    if (existing) return getDocument(tx, existing.id);

    await lineVariants(tx, items);
    const levels = await stockLevels(tx, skus);
    if (input.type === "entry" || input.type === "count") {
      // Lo que entra es de una variante. Lo que quedó sin repartir solo se puede contar para abajo.
      const { type, toStoreId } = input;
      const split = await withActiveVariants(tx, skus);
      const loose = items.find(
        (i) => i.variantId === null && split.has(i.sku) && (type === "entry" || i.quantity > levels(i, toStoreId).onHand),
      );
      if (loose) throw invalid(`Elegí de qué variante de ${loose.sku} es el stock.`);
    }
    if ("fromStoreId" in input) {
      const short = items.filter((i) => levels(i, input.fromStoreId).available < i.quantity);
      if (short.length > 0) throw await insufficientStock(tx, short);
    }

    const [document] = await tx
      .insert(stockDocuments)
      .values({ ...input, status: input.type === "transfer" ? "pending" : "done", createdBy: userId })
      .returning({ id: stockDocuments.id });
    const documentId = document!.id;
    await tx.insert(stockDocumentItems).values(items.map((i) => ({ ...i, documentId })));

    const origin = { userId, documentId };
    if (input.type === "entry") await applyMovements(tx, input.toStoreId, items, origin);
    if (input.type === "exit") await applyMovements(tx, input.fromStoreId, negative(items), origin);
    if (input.type === "count") {
      const { toStoreId } = input;
      const differences = items.map((i) => ({ ...i, quantity: i.quantity - levels(i, toStoreId).onHand }));
      await applyMovements(tx, toStoreId, differences, origin);
    }
    return getDocument(tx, documentId);
  });

export const setDocumentStatus = (db: Db, id: number, status: z.output<typeof statusBody>["status"], userId: string) =>
  db.transaction(async (tx) => {
    const [document] = await tx.select().from(stockDocuments).where(eq(stockDocuments.id, id)).for("no key update");
    if (!document) throw notFound("ese documento");
    if (document.status !== status) {
      const items = await tx
        .select({ sku: stockDocumentItems.sku, variantId: stockDocumentItems.variantId, quantity: stockDocumentItems.quantity })
        .from(stockDocumentItems)
        .where(eq(stockDocumentItems.documentId, id));
      const origin = { userId, documentId: id };
      // Solo los traslados pasan por "pending" e "in_transit", y siempre tienen las dos tiendas.
      switch (`${document.status} → ${status}`) {
        case "pending → in_transit":
          await applyMovements(tx, document.fromStoreId!, negative(items), origin);
          break;
        case "in_transit → done":
          await applyMovements(tx, document.toStoreId!, items, origin);
          break;
        case "in_transit → cancelled":
          await applyMovements(tx, document.fromStoreId!, items, origin);
          break;
        case "pending → cancelled":
          break;
        default:
          throw new ApiError(409, "invalid_transition", "El documento no puede pasar a ese estado.");
      }
      await tx.update(stockDocuments).set({ status }).where(eq(stockDocuments.id, id));
    }
    return getDocument(tx, id);
  });

export function documentRoutes(app: FastifyInstance, db: Db) {
  const view = { config: { can: [["documents", "view"]] } } as const;
  const edit = { config: { can: [["documents", "edit"]] } } as const;

  app.get("/documents", view, () =>
    listDocuments(db, or(notInArray(stockDocuments.status, ["done", "cancelled"]), gte(stockDocuments.createdAt, daysAgo(90)))),
  );
  app.post("/documents", edit, (req) => createDocument(db, parse(newDocument, req.body), req.user.id));
  app.post("/documents/:id/status", edit, (req) =>
    setDocumentStatus(db, parse(idParam, req.params).id, parse(statusBody, req.body).status, req.user.id),
  );
  app.get("/movements", { config: { can: [["documents", "view"], ["stock", "view"]] } }, async (req) => {
    const filter = parse(movementsQuery, req.query);
    const scope = sellerScope(req.user);
    const rows = await db
      .select({ movement: stockMovements, sellerId: salesOrders.sellerId })
      .from(stockMovements)
      .leftJoin(salesOrders, eq(salesOrders.id, stockMovements.orderId))
      .where(
        and(
          filter.sku ? eq(stockMovements.sku, filter.sku) : undefined,
          filter.storeId ? eq(stockMovements.storeId, filter.storeId) : undefined,
        ),
      )
      .orderBy(desc(stockMovements.id))
      .limit(100);
    // El stock es de la tienda y el movimiento se ve igual; de qué pedido fue, solo si ese pedido lo puede ver.
    return rows.map(({ movement, sellerId }) => (movement.orderId === null || inScope(scope, sellerId) ? movement : { ...movement, orderId: null }));
  });
}
