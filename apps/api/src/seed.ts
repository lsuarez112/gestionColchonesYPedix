import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { sellers, stockDocuments, stockMovements, users } from "./db/schema.ts";
import { hashPassword } from "./modules/manager/auth.ts";
import { createCategory, createProduct, createSeller, createStore } from "./modules/manager/catalog.ts";
import { createDocument, setDocumentStatus } from "./modules/manager/documents.ts";
import { daysAgo } from "./modules/manager/http.ts";
import { createOrder, setOrderStatus } from "./modules/manager/orders.ts";

const PRODUCTS = [
  { sku: "COL-140", category: "Colchones", name: "Colchón Resortes Premium 140×190", price: 489900, barcode: "7791234500013", minStock: 4,
    // El mismo colchón y el mismo código; cada una con su stock.
    variants: [{ name: "Con esquineros", active: true }, { name: "Tela jacquard", active: true }] },
  { sku: "COL-160", category: "Colchones", name: "Colchón Espuma Alta Densidad 160×200", price: 612000, barcode: "7791234500020", minStock: 3 },
  { sku: "SOM-140", category: "Sommiers y respaldos", name: "Sommier Clásico 140×190", price: 318400, barcode: "7791234500037", minStock: 4 },
  { sku: "SAB-QUE", category: "Blanquería", name: "Juego de sábanas Queen 400 hilos", price: 96000, barcode: "7791234500044", minStock: 6 },
  { sku: "PRO-IMP", category: "Blanquería", name: "Protector impermeable 140×190", price: 42000, barcode: "7791234500051", minStock: 6 },
  { sku: "ALM-VIS", category: "Almohadas", name: "Almohada Viscoelástica", price: 38500, barcode: "7791234500068", minStock: 10 },
  // Solo hay en el depósito central: el pedido pendiente de Río Cuarto necesita un traslado.
  { sku: "RES-140", category: "Sommiers y respaldos", name: "Respaldo tapizado 140", price: 172100, barcode: "7791234500075", minStock: 0 },
];
const COMMON = PRODUCTS.filter((p) => p.sku !== "RES-140").map((p) => p.sku);

const CUSTOMERS = [
  ["Lucía Romero", "San Martín 1240"], ["Martín Quiroga", "Bv. Illia 355"], ["Sofía Ledesma", "Av. Colón 2810"],
  ["Diego Peralta", "Rivadavia 78"], ["Carla Moyano", "Belgrano 940"], ["Javier Sosa", "Los Álamos 61"],
  ["Valeria Nieto", "9 de Julio 1502"], ["Pablo Cabrera", "Las Heras 417"], ["Romina Vega", "Sarmiento 233"],
  ["Gustavo Luna", "Mitre 1188"], ["Florencia Díaz", "Alvear 526"],
] as const;
const PAYMENTS = ["mercado_pago", "bank_transfer", "credit_card", "cash_on_delivery"] as const;
const ORDERS = 45;

/** Datos de muestra para desarrollo. No hace nada si ya hay vendedores. */
export const seedDemo = (db: Db) =>
  db.transaction(async (tx) => {
    if ((await tx.select({ id: sellers.id }).from(sellers).limit(1)).length > 0) return;

    // Autor de los movimientos; desactivado y con una clave que nadie conoce.
    const [author] = await tx
      .insert(users)
      .values({
        name: "Equipo de muestra",
        email: "muestra@example.com",
        status: "disabled",
        passwordHash: await hashPassword(randomUUID()),
      })
      .returning({ id: users.id });
    const userId = author!.id;

    /** now() es fijo en la transacción: identifica lo recién creado, y lo lleva al pasado. */
    const backdate = async (createdAt: Date) => {
      await tx.update(stockMovements).set({ createdAt }).where(eq(stockMovements.createdAt, sql`now()`));
      await tx.update(stockDocuments).set({ createdAt }).where(eq(stockDocuments.createdAt, sql`now()`));
    };

    const central = await createStore(tx, { name: "Depósito Central", address: "Av. Juan B. Justo 3400, Córdoba" });
    const paz = await createStore(tx, { name: "Local Carlos Paz", address: "San Martín 890, Villa Carlos Paz" });
    const sur = await createStore(tx, { name: "Local Río Cuarto", address: "Constitución 615, Río Cuarto" });

    const adminUrl = "https://admin.pedix.app";
    const storeUrl = "https://pedix.app/colchones-y-hogar-cordoba";
    const team = [
      { name: "Colchones y Hogar Córdoba", zone: "Córdoba Capital", contactName: "Andrea Bustos", phone: "5493515550142", storeIds: [central.id, paz.id] },
      { name: "Descanso Carlos Paz", zone: "Villa Carlos Paz", contactName: "Raúl Ferreyra", phone: "5493541555087", storeIds: [paz.id] },
      { name: "Sueños del Sur", zone: "Río Cuarto", contactName: "Paula Giménez", phone: "5493585550311", storeIds: [sur.id] },
      { name: "Casa Villa María", zone: "Villa María", contactName: "Hugo Maldonado", phone: "5493535550976", storeIds: [central.id] },
    ];
    const sellerIds: string[] = [];
    for (const [i, seller] of team.entries()) {
      sellerIds.push((await createSeller(tx, { ...seller, series: i + 1, storeUrl, adminUrl })).id);
    }

    const categoryIds = new Map<string, number>();
    for (const name of new Set(PRODUCTS.map((p) => p.category))) categoryIds.set(name, (await createCategory(tx, { name })).id);
    const variantIds = new Map<string, number[]>();
    for (const { category, ...product } of PRODUCTS) {
      const { variants } = await createProduct(tx, { ...product, categoryId: categoryIds.get(category) });
      variantIds.set(product.sku, variants.map((v) => v.id));
    }
    /** Con variantes, la que toca según `i`. */
    const line = (sku: string, quantity: number, i = 0) => {
      const ids = variantIds.get(sku)!;
      return { sku, variantId: ids[i % ids.length] ?? null, quantity };
    };
    for (const store of [central, paz, sur]) {
      const items = COMMON.flatMap((sku) => {
        const quantity = store === central ? 40 : 18;
        const ids = variantIds.get(sku)!;
        return ids.length === 0 ? [line(sku, quantity)] : ids.map((_, i) => line(sku, quantity / ids.length, i));
      });
      if (store === central) items.push(line("RES-140", 12));
      await createDocument(tx, { requestId: randomUUID(), type: "entry", toStoreId: store.id, notes: "Stock inicial", items }, userId);
    }
    await backdate(daysAgo(61));

    const order = (i: number, createdAt: Date, sellerId: string, items: ReturnType<typeof line>[]) => {
      const [customerName, address] = CUSTOMERS[i % CUSTOMERS.length]!;
      const deliveryMethod = i % 3 === 0 ? "pickup" : "delivery";
      return createOrder(tx, {
        requestId: randomUUID(),
        createdAt,
        sellerId,
        customerName,
        customerPhone: `549351555${String(1000 + i * 37)}`,
        customerAddress: deliveryMethod === "delivery" ? address : null,
        deliveryMethod,
        paymentMethod: PAYMENTS[i % PAYMENTS.length]!,
        items,
      });
    };

    // Del más viejo al más nuevo, así los saldos de los movimientos quedan en orden.
    for (let i = 0; i < ORDERS - 1; i++) {
      const createdAt = daysAgo(60 * (1 - i / ORDERS) ** 2);
      const items = [line(COMMON[i % COMMON.length]!, 1 + (i % 2), i / COMMON.length | 0)];
      if (i % 3 === 0) items.push(line(COMMON[(i + 4) % COMMON.length]!, 1, i));
      const { id } = await order(i, createdAt, sellerIds[i % sellerIds.length]!, items);

      const recent = ORDERS - i <= 12;
      const status = recent
        ? (["pending", "confirmed", "dispatched", "delivered"] as const)[i % 4]!
        : i % 9 === 4 ? "cancelled" : "delivered";
      // Algunos cancelados son devoluciones: primero salieron.
      if (status === "cancelled" && i % 2 === 0) await setOrderStatus(tx, id, "delivered", userId);
      if (status !== "pending") await setOrderStatus(tx, id, status, userId);
      await backdate(createdAt);
    }
    await order(ORDERS, daysAgo(0.1), sellerIds[2]!, [line("RES-140", 2)]);

    const transfer = (toStoreId: string, sku: string) =>
      createDocument(
        tx,
        { requestId: randomUUID(), type: "transfer", fromStoreId: central.id, toStoreId, items: [line(sku, 3)] },
        userId,
      );
    await transfer(paz.id, "ALM-VIS");
    const sent = await transfer(sur.id, "COL-140");
    await setDocumentStatus(tx, sent.id, "in_transit", userId);
    await backdate(daysAgo(0.1));
  });
