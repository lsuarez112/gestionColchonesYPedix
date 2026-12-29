import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Permissions } from "../modules/manager/permissions.ts";

const importe = (nombre: string) => numeric(nombre, { precision: 14, scale: 2, mode: "number" });
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true });
const bytes = customType<{ data: Uint8Array }>({ dataType: () => "bytea" });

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
    /** Identifica al pedido en Pedix (`attributes.documentId`). El número es para las personas. */
    documentId: text("document_id").notNull(),
    pedixOrderId: text("pedix_order_id").notNull(),
    totalAmount: importe("total_amount"),
    finalAmount: importe("final_amount"),
    deliveryCost: importe("delivery_cost"),
    couponDiscount: importe("coupon_discount"),
    paymentMethod: text("payment_method"),
    /** PAID es el único que significa pagado; en PARTIAL, `paidAmount` es lo ya cobrado. */
    paymentStatus: text("payment_status"),
    paidAmount: importe("paid_amount"),
    /** Cancelado o borrado en Pedix. */
    cancelled: boolean("cancelled").notNull().default(false),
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
    /** Pedido del gestor que se creó con este. Null: todavía por resolver (modules/pedix/inbox.ts). */
    salesOrderId: bigint("sales_order_id", { mode: "number" })
      .unique()
      .references(() => salesOrders.id),
    /** El equipo decidió no pasarlo al gestor. */
    dismissedAt: momento("dismissed_at"),
  },
  (t) => [
    uniqueIndex("orders_establishment_document_key").on(t.establishmentId, t.documentId),
    index("orders_created_at_pedix_idx").on(t.createdAtPedix),
    // La app consulta cada pocos segundos el último sin resolver.
    index("orders_unresolved_idx").on(t.id).where(sql`${t.salesOrderId} is null and ${t.dismissedAt} is null`),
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
    sku: text("sku"),
    price: importe("price"),
    /** Si está, es el precio que se cobra. */
    priceDiscount: importe("price_discount"),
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
    /** Nivel por módulo (modules/manager/permissions.ts). Al administrador no se le aplica. */
    permissions: jsonb("permissions").$type<Permissions>().notNull().default({}),
    /** Solo ve y trabaja con los pedidos de este vendedor. Null: con los de todos. Al administrador no se le aplica. */
    sellerId: text("seller_id").references((): AnyPgColumn => sellers.id),
    /** Con un vendedor asignado: además de los suyos, los pedidos que no tienen vendedor. */
    seesUnassigned: boolean("sees_unassigned").notNull().default(true),
    /** Tutoriales: las secciones ya recorridas y si pidió no verlos más (se pueden repetir a mano). */
    tours: jsonb("tours").$type<{ off: boolean; seen: string[] }>().notNull().default({ off: false, seen: [] }),
    /** Al cargar un pedido, repetir un artículo agrega otro renglón (para bonificar uno) en vez de sumar cantidad. */
    separateLines: boolean("separate_lines").notNull().default(false),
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
    /** Con el que se presenta ante los clientes en los mensajes. Vacío: `name`. */
    publicName: text("public_name").notNull().default(""),
    zone: text("zone").notNull().default(""),
    contactName: text("contact_name").notNull().default(""),
    phone: text("phone").notNull().default(""),
    series: integer("series").notNull().default(1),
    /** Color propio ("#rrggbb"); reemplaza al de `series`. */
    color: text("color"),
    storeUrl: text("store_url").notNull().default(""),
    adminUrl: text("admin_url").notNull().default(""),
    /** Cuenta de Pedix (`establishmentId`): decide a qué vendedor va cada pedido del webhook. */
    pedixEstablishmentId: text("pedix_establishment_id").unique(),
    /** Desactivado no recibe pedidos nuevos; su historial queda. */
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    check("sellers_series_check", sql`${t.series} between 1 and 5`),
    check("sellers_color_check", sql`${t.color} ~ '^#[0-9a-f]{6}$'`),
  ],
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

export const categories = pgTable(
  "categories",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("categories_name_key").on(sql`lower(${t.name})`)],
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
    description: text("description").notNull().default(""),
    /** Al borrar una categoría, sus artículos quedan sin ninguna. */
    categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
  },
  (t) => [
    check("products_sku_check", sql`${t.sku} ~ '^[A-Z0-9._-]{1,40}$'`),
    check("products_price_check", sql`${t.price} >= 0`),
    check("products_min_stock_check", sql`${t.minStock} >= 0`),
  ],
);

/**
 * Fotos del catálogo (modules/manager/photos.ts); la de menor `position` es la portada. Van en la base porque el front
 * las manda achicadas (unos 100 KB): así entran en su backup y el contenedor no necesita disco propio.
 */
export const productPhotos = pgTable(
  "product_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sku: text("sku")
      .notNull()
      .references(() => products.sku, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    type: text("type").notNull(),
    data: bytes("data").notNull(),
    /** La misma, chica, para listas y miniaturas. Null: es anterior a que existiera, o no se llegó a subir. */
    thumbnail: bytes("thumbnail"),
  },
  (t) => [index("product_photos_sku_idx").on(t.sku, t.position)],
);

/**
 * Versiones de un artículo que comparten su código: el mismo colchón con esquineros, por ejemplo. Cada una tiene su
 * stock, y el del artículo es la suma. Sin variantes, el stock es del artículo (`variant_id` null).
 */
export const productVariants = pgTable(
  "product_variants",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    sku: text("sku")
      .notNull()
      .references(() => products.sku, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    /** Precio propio (una con detalles, más barata). Null: el del artículo. */
    price: importe("price"),
    /** Desactivada no se ofrece en pedidos nuevos; los que ya la tienen la conservan. */
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    uniqueIndex("product_variants_sku_name_key").on(t.sku, sql`lower(${t.name})`),
    check("product_variants_price_check", sql`${t.price} >= 0`),
  ],
);

/** A qué artículo corresponde cada producto de una cuenta de Pedix. Cada cuenta tiene sus propios códigos. */
export const pedixProductLinks = pgTable(
  "pedix_product_links",
  {
    establishmentId: text("establishment_id").notNull(),
    productId: text("product_id").notNull(),
    /** Presentación elegida (medida, color). Vacío si el producto no tiene. */
    presentation: text("presentation").notNull().default(""),
    /** Nombre en Pedix al vincularlo, para reconocerlo en la lista. */
    name: text("name").notNull().default(""),
    sku: text("sku")
      .notNull()
      .references(() => products.sku),
    /** Variante del artículo, si la presentación de Pedix es una. Al borrarla, el vínculo se vuelve a pedir. */
    variantId: integer("variant_id").references(() => productVariants.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.establishmentId, t.productId, t.presentation] })],
);

/**
 * Físico por artículo, variante y tienda. Solo lo escribe `applyMovements`. En un artículo con variantes, lo que tiene
 * `variantId` null es lo que todavía no se repartió (lo que había antes de crearlas).
 */
export const stock = pgTable(
  "stock",
  {
    sku: text("sku")
      .notNull()
      .references(() => products.sku),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    variantId: integer("variant_id").references(() => productVariants.id),
    onHand: unidades("on_hand"),
  },
  (t) => [unique("stock_line_key").on(t.sku, t.storeId, t.variantId).nullsNotDistinct(), check("stock_on_hand_check", sql`${t.onHand} >= 0`)],
);

export const salesOrders = pgTable(
  "sales_orders",
  {
    /** También es el número que ve el equipo (#0001). */
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    requestId: uuid("request_id").unique(),
    /** Null: todavía no se sabe quién lo vendió. */
    sellerId: text("seller_id").references(() => sellers.id),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    source: text("source", { enum: ["manual", "pedix"] }).notNull().default("manual"),
    externalRef: text("external_ref"),
    /** Dónde ver el pedido completo en Pedix (solo los que llegaron de ahí). */
    externalUrl: text("external_url"),
    createdAt: creado(),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    /** Solo números. */
    customerDni: text("customer_dni"),
    customerEmail: text("customer_email"),
    customerAddress: text("customer_address"),
    deliveryMethod: text("delivery_method", { enum: ["delivery", "pickup"] }).notNull(),
    paymentMethod: text("payment_method", {
      enum: ["bank_transfer", "mercado_pago", "credit_card", "cash_on_delivery", "other"],
    }).notNull(),
    status: text("status", { enum: ["pending", "confirmed", "dispatched", "delivered", "cancelled"] })
      .notNull()
      .default("pending"),
    claimedBy: uuid("claimed_by").references(() => users.id),
    /** Indicaciones para entregar (tocar timbre, después de las 18); en Pedix, lo que escribió el cliente. `notes` es solo del equipo. */
    deliveryNote: text("delivery_note"),
    /** Se suma al total. */
    shippingCost: importe("shipping_cost").notNull().default(0),
    /** El envío corre por cuenta de la tienda: se informa como sin cargo y `shippingCost` queda en 0. */
    shippingFree: boolean("shipping_free").notNull().default(false),
    /** El total que informa Pedix, para avisar si no coincide con el de acá. */
    externalTotal: importe("external_total"),
    /** Descuentos (negativo) y recargos que Pedix aplicó al pedido entero. Se suma al total: así es lo que hay que cobrar. */
    adjustment: importe("adjustment").notNull().default(0),
    /** El medio de pago como lo nombra Pedix; puede ser uno propio de la tienda. */
    externalPaymentMethod: text("external_payment_method"),
    externalPaymentStatus: text("external_payment_status"),
    /** Lo que ya se cobró por Pedix. */
    externalPaid: importe("external_paid").notNull().default(0),
    /** Cuándo se canceló en Pedix. Si la mercadería ya había salido, el pedido sigue y se avisa. */
    externalCancelledAt: momento("external_cancelled_at"),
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
      sql`${t.paymentMethod} in ('bank_transfer', 'mercado_pago', 'credit_card', 'cash_on_delivery', 'other')`,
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
    /** Variante elegida. Una que ya se vendió no se puede borrar, solo desactivar. */
    variantId: integer("variant_id").references(() => productVariants.id),
    /** Nombre, variante y precio del momento de la venta. */
    name: text("name").notNull(),
    variant: text("variant").notNull().default(""),
    price: importe("price").notNull(),
    quantity: unidades("quantity"),
    /** Aclaraciones del renglón: opciones elegidas en Pedix ("Con funda"), un pedido especial. */
    details: text("details"),
    /** Orden del renglón en el pedido, desde 1. Un mismo artículo puede ir en varios renglones (uno bonificado y otro no). */
    line: integer("line").notNull(),
    /** Bonificado: se entrega y reserva stock, pero no se cobra. `price` conserva el de lista. */
    bonus: boolean("bonus").notNull().default(false),
  },
  (t) => [
    unique("sales_order_items_line_key").on(t.orderId, t.line),
    index("sales_order_items_sku_idx").on(t.sku),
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
    variantId: integer("variant_id").references(() => productVariants.id),
    quantity: unidades("quantity"),
  },
  (t) => [
    unique("stock_document_items_line_key").on(t.documentId, t.sku, t.variantId).nullsNotDistinct(),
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
    variantId: integer("variant_id").references(() => productVariants.id),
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

// --- Links de pago de Mercado Pago (modules/payments) ---

/** Combinación de cuotas y recargo que se ofrece al crear un link. El link guarda su propia copia. */
export const paymentPlans = pgTable(
  "payment_plans",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    name: text("name").notNull(),
    /** Máximo de cuotas: Mercado Pago no permite fijar una cantidad exacta. */
    installments: integer("installments").notNull(),
    surchargePercent: numeric("surcharge_percent", { precision: 5, scale: 2, mode: "number" }).notNull(),
    /** Cuotas sin interés: ninguna, todas hasta `installments`, o solo esa cantidad. */
    interestFree: text("interest_free", { enum: ["none", "upTo", "only"] }).notNull().default("none"),
  },
  (t) => [
    check("payment_plans_interest_free_check", sql`${t.interestFree} in ('none', 'upTo', 'only')`),
    uniqueIndex("payment_plans_name_key").on(sql`lower(${t.name})`),
    check("payment_plans_installments_check", sql`${t.installments} between 1 and 36`),
    check("payment_plans_surcharge_check", sql`${t.surchargePercent} between 0 and 200`),
  ],
);

export const paymentLinks = pgTable(
  "payment_links",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    /** También es el `external_reference` y la clave de idempotencia en Mercado Pago. */
    requestId: uuid("request_id").notNull().unique(),
    /** Null: link suelto. */
    orderId: bigint("order_id", { mode: "number" }).references(() => salesOrders.id),
    title: text("title").notNull(),
    /** Sin el recargo. */
    amount: importe("amount").notNull(),
    surchargePercent: numeric("surcharge_percent", { precision: 5, scale: 2, mode: "number" }).notNull(),
    /** Cuotas sin interés: ninguna, todas hasta `installments`, o solo esa cantidad. */
    interestFree: text("interest_free", { enum: ["none", "upTo", "only"] }).notNull().default("none"),
    /** Lo que se cobra: monto más recargo. */
    total: importe("total").notNull(),
    installments: integer("installments").notNull(),
    /** Orden de Mercado Pago ("ORD…"): une cada aviso con su link. */
    mpOrderId: text("mp_order_id").notNull(),
    url: text("url").notNull(),
    /** Hecho con las credenciales de prueba: no cobra de verdad. */
    test: boolean("test").notNull().default(false),
    status: text("status", { enum: ["active", "paid", "refunded", "cancelled"] }).notNull().default("active"),
    expiresAt: momento("expires_at"),
    /** Pago de Mercado Pago que lo cubrió. */
    paymentId: text("payment_id"),
    paidAt: momento("paid_at"),
    /** Cuotas que eligió el cliente. */
    paidInstallments: integer("paid_installments"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: creado(),
  },
  (t) => [
    index("payment_links_order_idx").on(t.orderId),
    index("payment_links_created_at_idx").on(t.createdAt),
    index("payment_links_mp_order_idx").on(t.mpOrderId),
    check("payment_links_interest_free_check", sql`${t.interestFree} in ('none', 'upTo', 'only')`),
    check("payment_links_status_check", sql`${t.status} in ('active', 'paid', 'refunded', 'cancelled')`),
    check("payment_links_total_check", sql`${t.amount} > 0 and ${t.total} >= ${t.amount}`),
  ],
);
