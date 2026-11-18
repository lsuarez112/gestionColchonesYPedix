CREATE TABLE "order_items" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "order_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"order_id" bigint NOT NULL,
	"position" integer NOT NULL,
	"pedix_item_id" text,
	"product_id" text,
	"product_name" text,
	"price" numeric(14, 2),
	"qty" numeric(12, 3),
	"details" text,
	"observations" text,
	"selected_options" jsonb,
	"selected_presentation" jsonb
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "orders_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"establishment_id" text NOT NULL,
	"pedix_order_id" text NOT NULL,
	"total_amount" numeric(14, 2),
	"final_amount" numeric(14, 2),
	"delivery_cost" numeric(14, 2),
	"coupon_discount" numeric(14, 2),
	"payment_method" text,
	"is_delivery" boolean,
	"customer_name" text,
	"customer_phone" text,
	"customer_address" text,
	"observations" text,
	"created_at_pedix" timestamp with time zone,
	"published_at" timestamp with time zone,
	"raw" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pedix_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pedix_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"message_id" text NOT NULL,
	"event_type" text,
	"establishment_id" text,
	"document_id" text,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"error" text,
	CONSTRAINT "pedix_events_status_check" CHECK ("pedix_events"."status" in ('pending', 'processed', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_product_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_establishment_pedix_order_key" ON "orders" USING btree ("establishment_id","pedix_order_id");--> statement-breakpoint
CREATE INDEX "orders_created_at_pedix_idx" ON "orders" USING btree ("created_at_pedix");--> statement-breakpoint
CREATE UNIQUE INDEX "pedix_events_message_id_key" ON "pedix_events" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "pedix_events_status_idx" ON "pedix_events" USING btree ("status","received_at");