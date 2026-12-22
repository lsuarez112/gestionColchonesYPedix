-- Va aparte de la 0019, que quedó vacía: una base ya la tenía aplicada así.
-- La nota del cliente es, en la práctica, una indicación para entregar.
ALTER TABLE "sales_orders" RENAME COLUMN "customer_note" TO "delivery_note";--> statement-breakpoint
-- Dónde ver el pedido completo en Pedix; los que ya entraron toman el de la cuenta del vendedor.
ALTER TABLE "sales_orders" ADD COLUMN "external_url" text;--> statement-breakpoint
UPDATE "sales_orders" o SET "external_url" = rtrim(s."admin_url", '/') || '/pedidos/' || o."external_ref"
FROM "sellers" s
WHERE o."seller_id" = s."id" AND o."source" = 'pedix' AND o."external_ref" IS NOT NULL AND s."admin_url" <> '';
