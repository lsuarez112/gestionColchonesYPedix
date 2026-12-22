CREATE TABLE "product_variants" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "product_variants_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sales_order_items" DROP CONSTRAINT "sales_order_items_order_id_sku_pk";--> statement-breakpoint
ALTER TABLE "pedix_product_links" ADD COLUMN "variant_id" integer;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "variant_id" integer;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "variant" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_sku_products_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."products"("sku") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_variants_sku_name_key" ON "product_variants" USING btree ("sku",lower("name"));--> statement-breakpoint
ALTER TABLE "pedix_product_links" ADD CONSTRAINT "pedix_product_links_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_line_key" UNIQUE NULLS NOT DISTINCT("order_id","sku","variant_id");