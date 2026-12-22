CREATE TABLE "payment_links" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payment_links_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"order_id" bigint,
	"title" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"surcharge_percent" numeric(5, 2) NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"installments" integer NOT NULL,
	"preference_id" text NOT NULL,
	"url" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"expires_at" timestamp with time zone,
	"payment_id" text,
	"paid_at" timestamp with time zone,
	"paid_installments" integer,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_links_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "payment_links_status_check" CHECK ("payment_links"."status" in ('active', 'paid', 'refunded', 'cancelled')),
	CONSTRAINT "payment_links_total_check" CHECK ("payment_links"."amount" > 0 and "payment_links"."total" >= "payment_links"."amount")
);
--> statement-breakpoint
CREATE TABLE "payment_plans" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payment_plans_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"installments" integer NOT NULL,
	"surcharge_percent" numeric(5, 2) NOT NULL,
	CONSTRAINT "payment_plans_installments_check" CHECK ("payment_plans"."installments" between 1 and 36),
	CONSTRAINT "payment_plans_surcharge_check" CHECK ("payment_plans"."surcharge_percent" between 0 and 200)
);
--> statement-breakpoint
ALTER TABLE "payment_links" ADD CONSTRAINT "payment_links_order_id_sales_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."sales_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_links" ADD CONSTRAINT "payment_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_links_order_idx" ON "payment_links" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "payment_links_created_at_idx" ON "payment_links" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_plans_name_key" ON "payment_plans" USING btree (lower("name"));