ALTER TABLE "sales_orders" DROP CONSTRAINT "sales_orders_payment_method_check";--> statement-breakpoint
DROP INDEX "orders_establishment_pedix_order_key";--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "sku" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "price_discount" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "document_id" text;--> statement-breakpoint
UPDATE "orders" SET "document_id" = "pedix_order_id";--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "document_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_status" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "paid_amount" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "cancelled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "adjustment" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "external_payment_method" text;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "external_payment_status" text;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "external_paid" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "external_cancelled_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_establishment_document_key" ON "orders" USING btree ("establishment_id","document_id");--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_payment_method_check" CHECK ("sales_orders"."payment_method" in ('bank_transfer', 'mercado_pago', 'credit_card', 'cash_on_delivery', 'other'));