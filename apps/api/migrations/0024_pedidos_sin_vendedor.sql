ALTER TABLE "sales_orders" ALTER COLUMN "seller_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "sees_unassigned" boolean DEFAULT true NOT NULL;