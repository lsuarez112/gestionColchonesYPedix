ALTER TABLE "sales_order_items" ADD COLUMN "details" text;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "customer_note" text;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "shipping_cost" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "external_total" numeric(14, 2);