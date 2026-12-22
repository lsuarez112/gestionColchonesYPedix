-- Un mismo artículo puede ir en varios renglones (uno bonificado y otro no): la clave del renglón pasa a ser su número.
ALTER TABLE "sales_order_items" DROP CONSTRAINT "sales_order_items_line_key";--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "line" integer;--> statement-breakpoint
-- Los que ya había se numeran en el orden en que se mostraban.
UPDATE "sales_order_items" i SET "line" = n.line
FROM (
  SELECT ctid, row_number() OVER (PARTITION BY "order_id" ORDER BY "sku", "variant") AS line FROM "sales_order_items"
) n
WHERE i.ctid = n.ctid;--> statement-breakpoint
ALTER TABLE "sales_order_items" ALTER COLUMN "line" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "bonus" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_line_key" UNIQUE("order_id","line");--> statement-breakpoint
-- Preferencia de cada usuario al cargar pedidos.
ALTER TABLE "users" ADD COLUMN "separate_lines" boolean DEFAULT false NOT NULL;
