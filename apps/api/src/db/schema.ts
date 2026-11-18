import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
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
