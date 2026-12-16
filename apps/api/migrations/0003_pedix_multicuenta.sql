CREATE TABLE "pedix_product_links" (
	"establishment_id" text NOT NULL,
	"product_id" text NOT NULL,
	"presentation" text DEFAULT '' NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"sku" text NOT NULL,
	CONSTRAINT "pedix_product_links_establishment_id_product_id_presentation_pk" PRIMARY KEY("establishment_id","product_id","presentation")
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "sales_order_id" bigint;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "dismissed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "pedix_establishment_id" text;--> statement-breakpoint
ALTER TABLE "pedix_product_links" ADD CONSTRAINT "pedix_product_links_sku_products_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."products"("sku") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_sales_order_id_sales_orders_id_fk" FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_sales_order_id_unique" UNIQUE("sales_order_id");--> statement-breakpoint
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_pedix_establishment_id_unique" UNIQUE("pedix_establishment_id");