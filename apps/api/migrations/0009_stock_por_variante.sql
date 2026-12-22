ALTER TABLE "stock" DROP CONSTRAINT "stock_sku_store_id_pk";--> statement-breakpoint
ALTER TABLE "stock_document_items" DROP CONSTRAINT "stock_document_items_document_id_sku_pk";--> statement-breakpoint
ALTER TABLE "stock" ADD COLUMN "variant_id" integer;--> statement-breakpoint
ALTER TABLE "stock_document_items" ADD COLUMN "variant_id" integer;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "variant_id" integer;--> statement-breakpoint
ALTER TABLE "stock" ADD CONSTRAINT "stock_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_document_items" ADD CONSTRAINT "stock_document_items_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock" ADD CONSTRAINT "stock_line_key" UNIQUE NULLS NOT DISTINCT("sku","store_id","variant_id");--> statement-breakpoint
ALTER TABLE "stock_document_items" ADD CONSTRAINT "stock_document_items_line_key" UNIQUE NULLS NOT DISTINCT("document_id","sku","variant_id");