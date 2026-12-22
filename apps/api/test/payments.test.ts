import { createHmac, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { crearApp } from "../src/app.ts";
import type { Db } from "../src/db/client.ts";
import { paymentLinks, users } from "../src/db/schema.ts";
import { ensureAdmin } from "../src/modules/manager/auth.ts";
import { createMercadoPago } from "../src/modules/payments/mercadopago.ts";
import { sinConfigurar } from "../src/modules/pedix/verifyPubSubJwt.ts";
import { crearDbDePrueba } from "./db.ts";

const SECRET = "clave-secreta";
const ADMIN = { email: "jefa@example.com", password: "clave-de-prueba" };

/** Mercado Pago simulado: lo que se le mandó y las órdenes que creó. */
const sent: { method: string; path: string; key: string | null; token: string | null; body: any }[] = [];
const orders = new Map<string, Record<string, unknown>>();
let down = false;
const fakeFetch = (async (url: string, init: RequestInit) => {
  const { pathname } = new URL(url);
  const headers = new Headers(init.headers);
  const key = headers.get("x-idempotency-key");
  const token = headers.get("authorization");
  sent.push({ method: init.method!, path: pathname, key, token, body: init.body && JSON.parse(String(init.body)) });
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  if (down) return reply(500, { errors: [{ code: "internal_error" }] });
  if (init.method === "POST" && !key) return reply(400, { errors: [{ code: "empty_required_header" }] });
  if (init.method === "POST" && pathname === "/v1/orders") {
    const id = `ORD${sent.length}ABC`;
    orders.set(id, { id, status: "created" });
    return reply(201, { id, status: "created", checkout_url: `https://www.mercadopago.com.ar/checkout/v1/redirect?order_id=${id}` });
  }
  const order = orders.get(pathname.split("/")[3]!);
  if (!order) return reply(404, { errors: [{ code: "order_not_found" }] });
  if (init.method === "POST") {
    if (order.status !== "created") return reply(409, { errors: [{ code: "cannot_cancel_order" }] });
    order.status = "canceled";
  }
  return reply(200, order);
}) as typeof fetch;

let db: Db;
let cerrar: () => Promise<void>;
let app: Awaited<ReturnType<typeof crearApp>>;
let admin: string;

const destino = { recibir: async () => ({ result: "failed" as const, error: "prueba" }) };
async function call(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown, cookie = admin) {
  const res = await app.inject({ method, url: `/api${url}`, payload: body as object, headers: { cookie } });
  return { status: res.statusCode, body: res.body ? res.json() : undefined, cookie: String(res.headers["set-cookie"]).split(";")[0]! };
}
const link = (extra = {}) => ({ requestId: randomUUID(), title: "Seña", amount: 1000, installments: 6, surchargePercent: 20, expiresInDays: 7, payerEmail: "ana@example.com", ...extra });
const find = async (id: number) => (await call("GET", "/payments/links")).body.find((l: { id: number }) => l.id === id);

/** Crea un link; su orden es la última que creó el simulado. */
async function newLink(extra = {}) {
  const { body } = await call("POST", "/payments/links", link(extra));
  return { id: body.id as number, order: [...orders.keys()].at(-1)! };
}

function notify(id: string, { secret = SECRET, signedId = id } = {}) {
  const ts = "1797800000";
  const v1 = createHmac("sha256", secret).update(`id:${signedId};request-id:aviso-1;ts:${ts};`).digest("hex");
  return app.inject({
    method: "POST",
    url: `/webhooks/mercadopago?data.id=${id}&type=order`,
    headers: { "x-request-id": "aviso-1", "x-signature": `ts=${ts},v1=${v1}` },
    payload: { type: "order", data: { id } },
  });
}
const become = (id: string, status: string) =>
  orders.set(id, {
    id,
    status,
    last_updated_date: "2026-12-20T13:00:00.045317772Z",
    transactions: { payments: [{ id: "PAY0", status: "failed" }, { id: "PAY1", status, payment_method: { id: "visa", installments: 3 } }] },
  });

beforeAll(async () => {
  ({ db, cerrar } = await crearDbDePrueba());
  const connect = (accessToken: string) => createMercadoPago({ accessToken, publicUrl: "https://gestor.example", webhookSecret: SECRET, fetch: fakeFetch });
  const mercadoPago = { live: connect("REAL"), test: connect("PRUEBA") };
  app = await crearApp({ verificar: sinConfigurar, destino, db, mercadoPago });
  await ensureAdmin(db, ADMIN.email, ADMIN.password);
  admin = (await call("POST", "/auth/login", ADMIN, "")).cookie;
}, 60_000);
afterAll(() => cerrar());

it("guarda planes de cuotas y recargo", async () => {
  const plan = (await call("POST", "/payments/plans", { name: "6 cuotas", installments: 6, surchargePercent: 18.5 })).body;
  expect(plan).toMatchObject({ installments: 6, surchargePercent: 18.5 });
  expect((await call("POST", "/payments/plans", { name: "6 CUOTAS", installments: 6, surchargePercent: 0 })).status).toBe(409);
  expect((await call("POST", "/payments/plans", { name: "Muchas", installments: 37, surchargePercent: 0 })).status).toBe(400);
  expect((await call("PATCH", `/payments/plans/${plan.id}`, { name: "Seis", installments: 6, surchargePercent: 20 })).body).toMatchObject({ name: "Seis" });
  expect((await call("DELETE", `/payments/plans/${plan.id}`)).status).toBe(204);
  expect((await call("GET", "/payments/plans")).body).toEqual([]);
});

it("crea el link con el recargo sumado, el máximo de cuotas y el vencimiento", async () => {
  const body = link({ amount: 999.99, surchargePercent: 12.5, expiresInDays: 3 });
  const created = await call("POST", "/payments/links", body);
  expect(created.body).toMatchObject({ amount: 999.99, total: 1124.99, installments: 6, status: "active", orderId: null });
  expect(sent.at(-1)).toMatchObject({
    path: "/v1/orders",
    key: body.requestId,
    body: {
      type: "online",
      processing_mode: "manual",
      external_reference: body.requestId,
      total_amount: "1124.99",
      items: [{ title: "Seña", quantity: 1, unit_price: "1124.99" }],
      payer: { email: "ana@example.com" },
      config: { payment_method: { max_installments: 6 } },
      expiration_time: "P3D",
    },
  });
  expect(created.body.url).toContain("order_id=ORD");
  const days = (new Date(created.body.expiresAt).getTime() - Date.now()) / 86_400_000;
  expect(days).toBeCloseTo(3, 2);
  expect((await call("POST", "/payments/links", link({ expiresInDays: null }))).status).toBe(400);
  expect((await call("POST", "/payments/links", link({ payerEmail: "" }))).status).toBe(400);

  // Reintentar no crea otro.
  const before = sent.length;
  expect((await call("POST", "/payments/links", body)).body.id).toBe(created.body.id);
  expect(sent.length).toBe(before);
});

it("no crea nada si Mercado Pago falla, y se puede reintentar", async () => {
  const body = link();
  down = true;
  expect(await call("POST", "/payments/links", body)).toMatchObject({ status: 502, body: { error: "mercado_pago" } });
  down = false;
  expect((await call("POST", "/payments/links", body)).status).toBe(200);
});

it("no cobra un pedido que no existe o está cancelado", async () => {
  expect((await call("POST", "/payments/links", link({ orderId: 999 }))).status).toBe(404);
  await call("POST", "/stores", { name: "Centro" });
  await call("POST", "/sellers", { name: "Vendedor", storeIds: ["centro"] });
  await call("POST", "/products", { sku: "A1", name: "A1", price: 10 });
  const order = (await call("POST", "/orders", {
    requestId: randomUUID(), sellerId: "vendedor", customerName: "Ana", customerPhone: "351", customerAddress: "",
    deliveryMethod: "pickup", paymentMethod: "mercado_pago", items: [{ sku: "A1", quantity: 1 }],
  })).body;
  expect((await call("POST", "/payments/links", link({ orderId: order.id }))).body).toMatchObject({ orderId: order.id, orderNumber: order.number });
  await call("POST", `/orders/${order.id}/status`, { status: "cancelled" });
  expect(await call("POST", "/payments/links", link({ orderId: order.id }))).toMatchObject({ status: 409, body: { error: "order_closed" } });
});

it("el aviso marca el link como pagado y después como devuelto", async () => {
  const { id, order } = await newLink();
  for (const status of ["processing", "failed"]) {
    become(order, status);
    expect((await notify(order)).statusCode).toBe(200);
    expect(await find(id)).toMatchObject({ status: "active" });
  }
  become(order, "processed");
  expect((await notify(order)).statusCode).toBe(200);
  expect(await find(id)).toMatchObject({ status: "paid", paymentId: "PAY1", paidInstallments: 3, paidAt: "2026-12-20T13:00:00.045Z" });

  become(order, "charged_back");
  await notify(order);
  expect(await find(id)).toMatchObject({ status: "refunded", paymentId: "PAY1" });
});

it("rechaza avisos sin firma válida e ignora lo que no es de un link", async () => {
  const { id, order } = await newLink();
  become(order, "processed");
  expect((await notify(order, { secret: "otra" })).statusCode).toBe(401);
  expect((await notify(order, { signedId: "ORD-OTRA" })).statusCode).toBe(401);
  expect((await app.inject({ method: "POST", url: `/webhooks/mercadopago?data.id=${order}&type=order`, payload: {} })).statusCode).toBe(401);
  expect(await find(id)).toMatchObject({ status: "active" });

  // "Simular notificación" y órdenes ajenas: ni se consultan.
  const before = sent.length;
  expect((await notify("123456")).statusCode).toBe(200);
  expect(sent.length).toBe(before);

  // Con Mercado Pago caído responde error, para que lo vuelva a mandar. La firma con el id en minúsculas también vale.
  down = true;
  expect((await notify(order)).statusCode).toBe(502);
  down = false;
  expect((await notify(order, { signedId: order.toLowerCase() })).statusCode).toBe(200);
  expect(await find(id)).toMatchObject({ status: "paid" });
});

it("cancela un link, salvo que se haya pagado o se esté pagando", async () => {
  const free = await newLink();
  expect((await call("POST", `/payments/links/${free.id}/cancel`)).body).toMatchObject({ status: "cancelled" });
  expect(orders.get(free.order)).toMatchObject({ status: "canceled" });

  const paid = await newLink();
  become(paid.order, "processed");
  expect((await call("POST", `/payments/links/${paid.id}/cancel`)).body).toMatchObject({ status: "paid", paymentId: "PAY1" });

  const paying = await newLink();
  become(paying.order, "processing");
  expect(await call("POST", `/payments/links/${paying.id}/cancel`)).toMatchObject({ status: 409, body: { error: "payment_in_process" } });
  expect(await find(paying.id)).toMatchObject({ status: "active" });
});

it("reemplazar un link anula el anterior, salvo que ya se haya pagado", async () => {
  const old = await newLink();
  const body = link({ replaces: old.id, amount: 2000 });
  const fresh = (await call("POST", "/payments/links", body)).body;
  expect(fresh).toMatchObject({ status: "active", amount: 2000 });
  expect(await find(old.id)).toMatchObject({ status: "cancelled" });
  expect(orders.get(old.order)).toMatchObject({ status: "canceled" });
  // Un reintento devuelve el mismo, sin tocar nada más.
  expect((await call("POST", "/payments/links", body)).body.id).toBe(fresh.id);

  const paid = await newLink();
  become(paid.order, "processed");
  expect(await call("POST", "/payments/links", link({ replaces: paid.id }))).toMatchObject({ status: 409, body: { error: "link_paid" } });
  expect(await call("POST", "/payments/links", link({ replaces: paid.id, orderId: 1 }))).toMatchObject({ status: 400 });
});

it("verificar trae el pago si el aviso no llegó, y un link vencido queda vencido", async () => {
  const { id, order } = await newLink();
  become(order, "processed");
  expect((await call("POST", `/payments/links/${id}/check`)).body).toMatchObject({ status: "paid", paymentId: "PAY1" });

  const old = await newLink();
  await db.update(paymentLinks).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(paymentLinks.id, old.id));
  become(old.order, "canceled");
  expect((await call("POST", `/payments/links/${old.id}/check`)).body).toMatchObject({ status: "expired" });
});

it("manda las cuotas sin interés del plan", async () => {
  const promo = (await call("POST", "/payments/plans", { name: "Promo 12", installments: 12, surchargePercent: 0, interestFree: "only" })).body;
  expect(promo).toMatchObject({ interestFree: "only" });
  await call("DELETE", `/payments/plans/${promo.id}`);

  const config = () => sent.at(-1)!.body.config.payment_method;
  await newLink({ installments: 12, interestFree: "only" });
  expect(config()).toEqual({ max_installments: 12, installments: { interest_free: { type: "list", values: [12] } } });
  await newLink({ installments: 6, interestFree: "upTo" });
  expect(config()).toEqual({ max_installments: 6, installments: { interest_free: { type: "range", values: [1, 6] } } });
  await newLink({ installments: 1, interestFree: "upTo" });
  expect(config()).toEqual({ max_installments: 1 });
});

it("al volver de pagar confirma con Mercado Pago, sin sesión", async () => {
  const { id, order } = await newLink();
  const { external_reference: reference, config } = sent.at(-1)!.body;
  expect(config.online).toMatchObject({ success_url: `https://gestor.example/pago/${reference}`, auto_return: "approved" });
  const back = async (query = "") => (await app.inject({ url: `/api/payments/return/${reference}${query}` })).json();

  // Lo que diga la URL no cuenta.
  expect(await back("?status=approved")).toMatchObject({ title: "Seña", total: 1200, status: "active", url: expect.stringContaining(order) });
  become(order, "processing");
  expect(await back()).toMatchObject({ status: "processing", url: null });
  become(order, "processed");
  expect(await back()).toEqual({ title: "Seña", total: 1200, test: false, status: "paid", url: null });
  expect(await find(id)).toMatchObject({ status: "paid", paymentId: "PAY1" });

  const before = sent.length;
  await back();
  expect(sent.length).toBe(before);
  expect((await app.inject({ url: `/api/payments/return/${randomUUID()}` })).statusCode).toBe(404);
});

it("un link de prueba usa las credenciales de prueba, y solo lo genera un administrador", async () => {
  expect((await call("GET", "/payments/modes")).body).toEqual({ live: true, test: true });
  const real = await newLink();
  expect(sent.at(-1)!.token).toBe("Bearer REAL");
  expect(await find(real.id)).toMatchObject({ test: false });

  const { id, order } = await newLink({ test: true });
  expect(sent.at(-1)!.token).toBe("Bearer PRUEBA");
  become(order, "processed");
  expect((await notify(order)).statusCode).toBe(200);
  expect(sent.at(-1)!.token).toBe("Bearer PRUEBA");
  expect(await find(id)).toMatchObject({ status: "paid", test: true });
  await call("POST", `/payments/links/${id}/check`);
  expect(sent.at(-1)!.token).toBe("Bearer PRUEBA");

  await db.update(users).set({ role: "operations", permissions: { payments: "edit" } }).where(eq(users.email, ADMIN.email));
  const before = sent.length;
  expect((await call("POST", "/payments/links", link({ test: true }))).status).toBe(403);
  expect(sent.length).toBe(before);
  expect((await call("POST", "/payments/links", link())).status).toBe(200);
  await db.update(users).set({ role: "admin" }).where(eq(users.email, ADMIN.email));
});

it("pide permiso y que Mercado Pago esté conectado", async () => {
  expect((await call("GET", "/payments/links", undefined, "")).status).toBe(401);
  const off = await crearApp({ verificar: sinConfigurar, destino, db });
  const res = await off.inject({ method: "POST", url: "/api/payments/links", payload: link(), headers: { cookie: admin } });
  expect(res.json()).toMatchObject({ error: "mercado_pago_off" });
  expect((await off.inject({ method: "POST", url: "/webhooks/mercadopago?data.id=1&type=order", payload: {} })).statusCode).toBe(401);
  await off.close();
});
