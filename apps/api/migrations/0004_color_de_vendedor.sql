ALTER TABLE "sellers" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_color_check" CHECK ("sellers"."color" ~ '^#[0-9a-f]{6}$');