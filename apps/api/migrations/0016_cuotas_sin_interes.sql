ALTER TABLE "payment_links" ADD COLUMN "interest_free" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_plans" ADD COLUMN "interest_free" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_links" ADD CONSTRAINT "payment_links_interest_free_check" CHECK ("payment_links"."interest_free" in ('none', 'upTo', 'only'));--> statement-breakpoint
ALTER TABLE "payment_plans" ADD CONSTRAINT "payment_plans_interest_free_check" CHECK ("payment_plans"."interest_free" in ('none', 'upTo', 'only'));