-- Pedidos se reparte en permisos propios: preparar y entregar, cancelar y links de pago.
-- Nadie pierde lo que podía hacer: quien editaba pedidos recibe los tres; quien los veía, ve los links.
UPDATE "users" SET "permissions" = "permissions" || '{"fulfillment":"edit","cancel":"edit","payments":"edit"}'::jsonb
WHERE "permissions"->>'orders' = 'edit';
--> statement-breakpoint
UPDATE "users" SET "permissions" = "permissions" || '{"payments":"view"}'::jsonb
WHERE "permissions"->>'orders' = 'view';
