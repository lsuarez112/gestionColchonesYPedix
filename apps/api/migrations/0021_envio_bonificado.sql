-- El envío bonificado: se informa sin cargo en vez de quedar en blanco.
ALTER TABLE "sales_orders" ADD COLUMN "shipping_free" boolean DEFAULT false NOT NULL;