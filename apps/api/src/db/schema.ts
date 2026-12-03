import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const importe = (nombre: string) => numeric(nombre, { precision: 14, scale: 2, mode: "number" });
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true });

/** Cada push recibido de Pedix, con el cuerpo completo. Es la fuente para reprocesar. */
export const pedixEvents = pgTable(
  "pedix_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    messageId: text("message_id").notNull(),
    eventType: text("event_type"),
    establishmentId: text("establishment_id"),
    documentId: text("document_id"),
    payload: jsonb("payload").notNull(),
    receivedAt: momento("received_at").notNull().defaultNow(),
    status: text("status", { enum: ["pending", "processed", "failed"] }).notNull().default("pending"),
    error: text("error"),
  },
  (t) => [
    uniqueIndex("pedix_events_message_id_key").on(t.messageId),
    index("pedix_events_status_idx").on(t.status, t.receivedAt),
    check("pedix_events_status_check", sql`${t.status} in ('pending', 'processed', 'failed')`),
  ],
);

/** Un pedido por tienda y número de Pedix. Las reentregas actualizan esta fila, no crean otra. */
export const orders = pgTable(
  "orders",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    establishmentId: text("establishment_id").notNull(),
    pedixOrderId: text("pedix_order_id").notNull(),
    totalAmount: importe("total_amount"),
    finalAmount: importe("final_amount"),
    deliveryCost: importe("delivery_cost"),
    couponDiscount: importe("coupon_discount"),
    paymentMethod: text("payment_method"),
    isDelivery: boolean("is_delivery"),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    customerAddress: text("customer_address"),
    observations: text("observations"),
    createdAtPedix: momento("created_at_pedix"),
    /** Momento en que Pub/Sub publicó el último evento aplicado: evita que uno viejo pise a uno nuevo. */
    publishedAt: momento("published_at"),
    raw: jsonb("raw").notNull(),
    createdAt: momento("created_at").notNull().defaultNow(),
    updatedAt: momento("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("orders_establishment_pedix_order_key").on(t.establishmentId, t.pedixOrderId),
    index("orders_created_at_pedix_idx").on(t.createdAtPedix),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    orderId: bigint("order_id", { mode: "number" })
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    pedixItemId: text("pedix_item_id"),
    productId: text("product_id"),
    productName: text("product_name"),
    price: importe("price"),
    qty: numeric("qty", { precision: 12, scale: 3, mode: "number" }),
    details: text("details"),
    observations: text("observations"),
    selectedOptions: jsonb("selected_options"),
    selectedPresentation: jsonb("selected_presentation"),
  },
  (t) => [index("order_items_order_idx").on(t.orderId), index("order_items_product_idx").on(t.productId)],
);

// --- Gestor de pedidos (docs/api-contract.md). Las tablas de arriba son la bandeja cruda de Pedix. ---

const unidades = (nombre: string) => integer(nombre).notNull();
const creado = () => momento("created_at").notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["admin", "operations"] }).notNull().default("operations"),
    status: text("status", { enum: ["pending", "active", "disabled"] }).notNull().default("pending"),
    lastSeenAt: momento("last_seen_at"),
    createdAt: creado(),
  },
  (t) => [
    check("users_email_check", sql`${t.email} = lower(${t.email})`),
    check("users_role_check", sql`${t.role} in ('admin', 'operations')`),
    check("users_status_check", sql`${t.status} in ('pending', 'active', 'disabled')`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 del token; el token solo lo tiene la cookie. */
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: momento("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const stores = pgTable("stores", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  active: boolean("active").notNull().default(true),
});

export const sellers = pgTable(
  "sellers",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    zone: text("zone").notNull().default(""),
    contactName: text("contact_name").notNull().default(""),
    phone: text("phone").notNull().default(""),
    series: integer("series").notNull().default(1),
    storeUrl: text("store_url").notNull().default(""),
    adminUrl: text("admin_url").notNull().default(""),
  },
  (t) => [check("sellers_series_check", sql`${t.series} between 1 and 5`)],
);

/** Tiendas de cada vendedor; la de menor `position` es la preferida. */
export const sellerStores = pgTable(
  "seller_stores",
  {
    sellerId: text("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.sellerId, t.storeId] })],
);

export const products = pgTable(
  "products",
  {
    sku: text("sku").primaryKey(),
    name: text("name").notNull(),
    price: importe("price").notNull(),
    barcode: text("barcode").unique(),
    minStock: unidades("min_stock").default(0),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    check("products_sku_check", sql`${t.sku} ~ '^[A-Z0-9._-]{1,40}$'`),
    check("products_price_check", sql`${t.price} >= 0`),
    check("products_min_stock_check", sql`${t.minStock} >= 0`),
  ],
);

/** Físico por artículo y tienda. Solo lo escribe `applyMovements`. */
export const stock = pgTable(
  "stock",
  {
    sku: text("sku")
      .notNull()
      .references(() => products.sku),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    onHand: unidades("on_hand"),
  },
  (t) => [primaryKey({ columns: [t.sku, t.storeId] }), check("stock_on_hand_check", sql`${t.onHand} >= 0`)],
);

export const salesOrders = pgTable(
  "sales_orders",
  {
    /** También es el número que ve el equipo (#0001). */
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    requestId: uuid("request_id").unique(),
    sellerId: text("seller_id")
      .notNull()
      .references(() => sellers.id),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    source: text("source", { enum: ["manual", "pedix"] }).notNull().default("manual"),
    externalRef: text("external_ref"),
    createdAt: creado(),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerAddress: text("customer_address"),
    deliveryMethod: text("delivery_method", { enum: ["delivery", "pickup"] }).notNull(),
    paymentMethod: text("payment_method", {
      enum: ["bank_transfer", "mercado_pago", "credit_card", "cash_on_delivery"],
    }).notNull(),
    status: text("status", { enum: ["pending", "confirmed", "dispatched", "delivered", "cancelled"] })
      .notNull()
      .default("pending"),
    claimedBy: uuid("claimed_by").references(() => users.id),
    notes: text("notes"),
    deliveryDate: date("delivery_date", { mode: "string" }),
    deliverySlot: text("delivery_slot"),
    remitoIssuedAt: momento("remito_issued_at"),
  },
  (t) => [
    uniqueIndex("sales_orders_seller_external_ref_key").on(t.sellerId, t.externalRef),
    index("sales_orders_created_at_idx").on(t.createdAt),
    index("sales_orders_status_idx").on(t.status),
    check("sales_orders_source_check", sql`${t.source} in ('manual', 'pedix')`),
    check("sales_orders_delivery_method_check", sql`${t.deliveryMethod} in ('delivery', 'pickup')`),
    check(
      "sales_orders_payment_method_check",
      sql`${t.paymentMethod} in ('bank_transfer', 'mercado_pago', 'credit_card', 'cash_on_delivery')`,
    ),
    check(
      "sales_orders_status_check",
      sql`${t.status} in ('pending', 'confirmed', 'dispatched', 'delivered', 'cancelled')`,
    ),
  ],
);

export const salesOrderItems = pgTable(
  "sales_order_items",
  {
    orderId: bigint("order_id", { mode: "number" })
      .notNull()
      .references(() => salesOrders.id, { onDelete: "cascade" }),
    sku: text("sku")
      .notNull()
      .references(() => products.sku),
    /** Nombre y precio del momento de la venta. */
    name: text("name").notNull(),
    price: importe("price").notNull(),
    quantity: unidades("quantity"),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.sku] }),
    check("sales_order_items_quantity_check", sql`${t.quantity} > 0`),
    check("sales_order_items_price_check", sql`${t.price} >= 0`),
  ],
);

export const stockDocuments = pgTable(
  "stock_documents",
  {
    /** También es el número que ve el equipo (TRA-0001). */
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    requestId: uuid("request_id").notNull().unique(),
    type: text("type", { enum: ["entry", "exit", "count", "transfer"] }).notNull(),
    status: text("status", { enum: ["pending", "in_transit", "done", "cancelled"] }).notNull(),
    fromStoreId: text("from_store_id").references(() => stores.id),
    toStoreId: text("to_store_id").references(() => stores.id),
    orderId: bigint("order_id", { mode: "number" }).references(() => salesOrders.id),
    notes: text("notes"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: creado(),
  },
  (t) => [
    index("stock_documents_created_at_idx").on(t.createdAt),
    index("stock_documents_status_idx").on(t.status),
    check("stock_documents_status_check", sql`${t.status} in ('pending', 'in_transit', 'done', 'cancelled')`),
    check(
      "stock_documents_type_check",
      sql`case ${t.type}
        when 'entry' then ${t.fromStoreId} is null and ${t.toStoreId} is not null
        when 'count' then ${t.fromStoreId} is null and ${t.toStoreId} is not null
        when 'exit' then ${t.fromStoreId} is not null and ${t.toStoreId} is null
        when 'transfer' then ${t.fromStoreId} is not null and ${t.toStoreId} is not null and ${t.fromStoreId} <> ${t.toStoreId}
        else false end`,
    ),
  ],
);

export const stockDocumentItems = pgTable(
  "stock_document_items",
  {
    documentId: bigint("document_id", { mode: "number" })
      .notNull()
      .references(() => stockDocuments.id, { onDelete: "cascade" }),
    sku: text("sku")
      .notNull()
      .references(() => products.sku),
    quantity: unidades("quantity"),
  },
  (t) => [
    primaryKey({ columns: [t.documentId, t.sku] }),
    check("stock_document_items_quantity_check", sql`${t.quantity} >= 0`),
  ],
);

/** Historial de cambios del físico, con el saldo que dejó cada uno. */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    createdAt: creado(),
    userId: uuid("user_id").references(() => users.id),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    sku: text("sku")
      .notNull()
      .references(() => products.sku),
    quantity: unidades("quantity"),
    balance: unidades("balance"),
    documentId: bigint("document_id", { mode: "number" }).references(() => stockDocuments.id),
    orderId: bigint("order_id", { mode: "number" }).references(() => salesOrders.id),
  },
  (t) => [
    index("stock_movements_sku_idx").on(t.sku, t.id),
    index("stock_movements_store_idx").on(t.storeId, t.id),
    check("stock_movements_quantity_check", sql`${t.quantity} <> 0`),
    check("stock_movements_balance_check", sql`${t.balance} >= 0`),
  ],
);
