ALTER TABLE "users" ADD COLUMN "seller_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "orders_unresolved_idx" ON "orders" USING btree ("id") WHERE "orders"."sales_order_id" is null and "orders"."dismissed_at" is null;--> statement-breakpoint
CREATE INDEX "payment_links_mp_order_idx" ON "payment_links" USING btree ("mp_order_id");--> statement-breakpoint
CREATE INDEX "sales_order_items_sku_idx" ON "sales_order_items" USING btree ("sku");