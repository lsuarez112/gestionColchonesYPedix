ALTER TABLE "users" ADD COLUMN "permissions" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
-- Quien ya usaba la app sigue pudiendo todo lo que podía; los registros nuevos empiezan sin acceso.
UPDATE "users" SET "permissions" = '{"orders":"edit","stock":"edit","prices":"edit","documents":"edit","sellers":"view","reports":"view"}'::jsonb WHERE "role" = 'operations';
