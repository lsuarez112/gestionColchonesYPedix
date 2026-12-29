import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearApp } from "../src/app.ts";
import { cargarConfig } from "../src/config.ts";
import type { Db } from "../src/db/client.ts";
import { sessions, users } from "../src/db/schema.ts";
import { ensureAdmin } from "../src/modules/manager/auth.ts";
import { createOrder } from "../src/modules/manager/orders.ts";
import { sinConfigurar } from "../src/modules/pedix/verifyPubSubJwt.ts";
import { seedDemo } from "../src/seed.ts";
import { crearDbDePrueba } from "./db.ts";

// Una base para todo el archivo: cada test usa su propio artículo.
let db: Db;
let cerrar: () => Promise<void>;
let app: Awaited<ReturnType<typeof crearApp>>;
let admin: string;

const ADMIN = { email: "jefa@example.com", password: "clave-de-prueba" };

async function call(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown, cookie = admin) {
  const res = await app.inject({ method, url: `/api${url}`, payload: body as object, headers: { cookie } });
  return { status: res.statusCode, body: res.body ? res.json() : undefined, cookie: String(res.headers["set-cookie"]).split(";")[0]! };
}
const login = (email: string, password: string) => call("POST", "/auth/login", { email, password }, "");

let count = 0;
/** Artículo nuevo con su stock inicial en cada tienda. */
async function product(stock: Record<string, number> = {}) {
  const sku = `ART-${++count}`;
  expect((await call("POST", "/products", { sku, name: sku, price: 100.5 })).status).toBe(200);
  for (const [toStoreId, quantity] of Object.entries(stock)) await document({ type: "entry", toStoreId, items: [{ sku, quantity }] });
  return sku;
}
const document = (body: object) => call("POST", "/documents", { requestId: randomUUID(), ...body });
const orderBody = (sku: string, quantity: number) => ({
  requestId: randomUUID(),
  sellerId: "vendedor",
  customerName: "Cliente",
  customerPhone: "351",
  customerAddress: "",
  deliveryMethod: "pickup",
  paymentMethod: "mercado_pago",
  items: [{ sku, quantity }],
});
const order = async (sku: string, quantity: number, extra = {}) =>
  (await call("POST", "/orders", { ...orderBody(sku, quantity), ...extra })).body;
const status = (id: number, next: string) => call("POST", `/orders/${id}/status`, { status: next });
/** [físico, reservado] */
async function levels(sku: string, storeId = "centro") {
  const all = (await call("GET", "/products")).body as { sku: string; stock: { storeId: string; onHand: number; reserved: number }[] }[];
  const row = all.find((p) => p.sku === sku)!.stock.find((s) => s.storeId === storeId)!;
  return [row.onHand, row.reserved];
}
/** [físico, reservado] de cada variante, en orden. */
async function variantLevels(sku: string, storeId = "centro") {
  type Variant = { stock: { storeId: string; onHand: number; reserved: number }[] };
  const all = (await call("GET", "/products")).body as { sku: string; variants: Variant[] }[];
  return all.find((p) => p.sku === sku)!.variants.map((v) => {
    const row = v.stock.find((s) => s.storeId === storeId)!;
    return [row.onHand, row.reserved];
  });
}

beforeAll(async () => {
  ({ db, cerrar } = await crearDbDePrueba());
  app = await crearApp({ verificar: sinConfigurar, destino: { recibir: async () => ({ result: "failed", error: "prueba" }) }, db });
  expect(await ensureAdmin(db)).toBe(false);
  expect(await ensureAdmin(db, ADMIN.email, ADMIN.password)).toBe(true);
  admin = (await login(" Jefa@Example.com ", ADMIN.password)).cookie;
  await call("POST", "/stores", { name: "Centro" });
  await call("POST", "/stores", { name: "Norte" });
  const seller = await call("POST", "/sellers", { name: "Vendedor", storeIds: ["centro", "norte"] });
  expect(seller.body).toMatchObject({ id: "vendedor", storeIds: ["centro", "norte"], series: 1, connection: "ok" });
}, 60_000);
afterAll(() => cerrar());

it("un vendedor puede tener un color propio y volver al de su serie", async () => {
  const patch = (color: unknown) => call("PATCH", "/sellers/vendedor", { color });
  expect((await patch("#1A2B3C")).body).toMatchObject({ color: "#1a2b3c", series: 1 });
  expect((await patch("red")).status).toBe(400);
  expect((await patch("#1a2b3c80")).status).toBe(400);
  expect((await call("PATCH", "/sellers/vendedor", { zone: "Centro" })).body).toMatchObject({ color: "#1a2b3c" });
  expect((await patch(null)).body).toMatchObject({ color: null, series: 1 });
});

it("borra una tienda o un vendedor solo si nunca se usó", async () => {
  await call("POST", "/stores", { name: "Para borrar" });
  await call("POST", "/sellers", { name: "Sin ventas", storeIds: ["para-borrar"] });
  const only = await call("DELETE", "/stores/para-borrar");
  expect(only).toMatchObject({ status: 409, body: { error: "in_use" } });
  expect(only.body.message).toContain("Sin ventas");
  await call("PATCH", "/sellers/sin-ventas", { storeIds: ["para-borrar", "centro"] });
  expect((await call("DELETE", "/stores/para-borrar")).status).toBe(204);
  expect((await call("DELETE", "/stores/para-borrar")).status).toBe(404);
  const seller = (id: string) => call("GET", "/sellers").then((r) => r.body.find((s: { id: string }) => s.id === id));
  expect((await seller("sin-ventas")).storeIds).toEqual(["centro"]);
  expect((await call("DELETE", "/sellers/sin-ventas")).status).toBe(204);
  expect(await seller("sin-ventas")).toBeUndefined();

  // Con historial, ninguno de los dos.
  await order(await product({ centro: 1 }), 1);
  expect(await call("DELETE", "/stores/centro")).toMatchObject({ status: 409, body: { error: "in_use" } });
  expect(await call("DELETE", "/sellers/vendedor")).toMatchObject({ status: 409, body: { error: "in_use" } });
});

it("guarda el DNI y el correo del cliente, que son opcionales", async () => {
  const sku = await product({ centro: 5 });
  expect(await order(sku, 1)).toMatchObject({ customerDni: null, customerEmail: null });
  const { id, ...created } = await order(sku, 1, { customerDni: "12.345.678", customerEmail: " ana@example.com " });
  expect(created).toMatchObject({ customerDni: "12345678", customerEmail: "ana@example.com" });
  const patch = (body: object) => call("PATCH", `/orders/${id}`, body);
  expect((await patch({ customerDni: "123" })).status).toBe(400);
  expect((await patch({ customerEmail: "ana" })).status).toBe(400);
  expect((await patch({ notes: "x" })).body).toMatchObject({ customerDni: "12345678", customerEmail: "ana@example.com" });
  expect((await patch({ customerDni: "", customerEmail: null })).body).toMatchObject({ customerDni: null, customerEmail: null });
});

it("el envío suma al total; la nota del cliente y las aclaraciones van aparte", async () => {
  const sku = await product({ centro: 5 });
  const { id, ...created } = await order(sku, 1, {
    items: [{ sku, quantity: 2, price: 100, details: "Con funda" }],
    shippingCost: 50,
    deliveryNote: "Tocar timbre",
  });
  expect(created).toMatchObject({ total: 250, shippingCost: 50, deliveryNote: "Tocar timbre", notes: null, items: [{ details: "Con funda" }] });
  const patch = (body: object) => call("PATCH", `/orders/${id}`, body);
  // Cambiar la cantidad sin mandar la aclaración la conserva.
  expect((await patch({ items: [{ sku, quantity: 3 }] })).body).toMatchObject({ total: 350, items: [{ details: "Con funda", price: 100 }] });
  expect((await patch({ shippingCost: 0, items: [{ sku, quantity: 3, details: null }] })).body).toMatchObject({ total: 300, items: [{ details: null }] });
});

it("el envío bonificado no se cobra, y cobrarlo le saca la bonificación", async () => {
  const sku = await product({ centro: 5 });
  const { id, ...created } = await order(sku, 1, { items: [{ sku, quantity: 1, price: 100 }], shippingCost: 50, shippingFree: true });
  expect(created).toMatchObject({ total: 100, shippingCost: 0, shippingFree: true });
  const patch = (body: object) => call("PATCH", `/orders/${id}`, body);
  expect((await patch({ notes: "x" })).body).toMatchObject({ shippingFree: true });
  expect((await patch({ shippingCost: 30 })).body).toMatchObject({ total: 130, shippingCost: 30, shippingFree: false });
});

it("un artículo puede ir en dos renglones, uno bonificado: reserva todo y cobra uno", async () => {
  const sku = await product({ centro: 5 });
  const { id, ...created } = await order(sku, 1, { items: [{ sku, quantity: 2, price: 100 }, { sku, quantity: 1, price: 100, bonus: true }] });
  expect(created).toMatchObject({ total: 200, items: [{ quantity: 2, bonus: false }, { quantity: 1, bonus: true }] });
  const patch = (body: object) => call("PATCH", `/orders/${id}`, body);
  // Sin decir `bonus`, cada renglón conserva el suyo, en orden.
  expect((await patch({ items: [{ sku, quantity: 1 }, { sku, quantity: 2 }] })).body).toMatchObject({ total: 100, items: [{ bonus: false }, { bonus: true }] });
  // Despachar mueve el stock sumado, una sola vez.
  for (const status of ["confirmed", "dispatched"]) expect((await call("POST", `/orders/${id}/status`, { status })).status).toBe(200);
});

it("cambia el vendedor de un pedido, a uno activo", async () => {
  const sku = await product({ centro: 5 });
  await call("POST", "/sellers", { name: "Otra vendedora", storeIds: ["centro"] });
  const { id } = await order(sku, 1);
  const assign = (sellerId: string) => call("PATCH", `/orders/${id}`, { sellerId });
  expect((await assign("otra-vendedora")).body).toMatchObject({ sellerId: "otra-vendedora", storeId: "centro" });
  expect((await assign("no-existe")).status).toBe(400);
  await call("PATCH", "/sellers/vendedor", { active: false });
  expect(await assign("vendedor")).toMatchObject({ status: 409, body: { error: "seller_inactive" } });
  await call("PATCH", "/sellers/vendedor", { active: true });
  await status(id, "delivered");
  expect((await assign("vendedor")).body).toMatchObject({ sellerId: "vendedor", status: "delivered" });
  await status(id, "cancelled");
  expect(await assign("otra-vendedora")).toMatchObject({ status: 409, body: { error: "order_closed" } });
});

it("al desactivar un vendedor cancela lo que no salió y no recibe más pedidos", async () => {
  const sku = await product({ centro: 10 });
  await call("POST", "/sellers", { name: "Se va", storeIds: ["centro"] });
  const sale = (quantity: number) => order(sku, quantity, { sellerId: "se-va" });
  const [pending, confirmed, out, delivered] = [await sale(1), await sale(2), await sale(3), await sale(1)];
  await status(confirmed.id, "confirmed");
  await status(out.id, "dispatched");
  await status(delivered.id, "delivered");
  const other = await order(sku, 1);
  expect(await levels(sku)).toEqual([6, 4]);

  expect((await call("PATCH", "/sellers/se-va", { active: false })).body).toMatchObject({ active: false, cancelledOrders: 2 });
  const all = (await call("GET", "/orders")).body as { id: number; status: string }[];
  const statusOf = (o: { id: number }) => all.find((x) => x.id === o.id)!.status;
  expect([pending, confirmed, out, delivered, other].map(statusOf)).toEqual(["cancelled", "cancelled", "dispatched", "delivered", "pending"]);
  // Se libera la reserva; lo despachado no vuelve.
  expect(await levels(sku)).toEqual([6, 1]);
  expect(await call("POST", "/orders", { ...orderBody(sku, 1), sellerId: "se-va" })).toMatchObject({ status: 409, body: { error: "seller_inactive" } });

  expect((await call("PATCH", "/sellers/se-va", { active: true })).body).toMatchObject({ active: true, cancelledOrders: 0 });
  expect((await call("POST", "/orders", { ...orderBody(sku, 1), sellerId: "se-va" })).status).toBe(200);
});

describe("catálogo", () => {
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(80 * 1024, 7)]);
  const upload = async (sku: string, payload: Buffer = JPEG, cookie = admin) => {
    const res = await app.inject({ method: "POST", url: `/api/products/${sku}/photos`, payload, headers: { cookie, "content-type": "image/jpeg" } });
    return { status: res.statusCode, body: res.json() };
  };
  const find = async (sku: string) => (await call("GET", "/products")).body.find((p: { sku: string }) => p.sku === sku);

  it("las categorías se crean, se renombran y al borrarlas el artículo queda sin ninguna", async () => {
    const sku = await product();
    expect(await find(sku)).toMatchObject({ description: "", categoryId: null, photos: [] });
    const { id } = (await call("POST", "/categories", { name: " Colchones " })).body;
    expect((await call("POST", "/categories", { name: "colchones" })).status).toBe(409);
    expect((await call("POST", "/categories", { name: " " })).status).toBe(400);
    expect((await call("PATCH", `/categories/${id}`, { name: "COLCHONES" })).body).toEqual({ id, name: "COLCHONES" });
    expect((await call("PATCH", `/products/${sku}`, { description: "Dos plazas", categoryId: id })).body).toMatchObject({ description: "Dos plazas", categoryId: id });
    expect((await call("PATCH", `/products/${sku}`, { categoryId: 99_999 })).status).toBe(400);
    expect((await call("DELETE", `/categories/${id}`)).status).toBe(204);
    expect((await call("DELETE", `/categories/${id}`)).status).toBe(404);
    expect(await find(sku)).toMatchObject({ categoryId: null, description: "Dos plazas" });
  });

  it("guarda hasta 3 fotos, las ordena y las borra", async () => {
    const sku = await product();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await upload(sku)).body.id);
    expect((await find(sku)).photos).toEqual(ids);
    expect(await upload(sku)).toMatchObject({ status: 409, body: { error: "too_many_photos" } });

    const photo = await app.inject({ url: `/api/photos/${ids[0]}`, headers: { cookie: admin } });
    expect(photo.headers["content-type"]).toBe("image/jpeg");
    expect(photo.rawPayload.equals(JPEG)).toBe(true);
    expect((await app.inject({ url: `/api/photos/${ids[0]}` })).statusCode).toBe(401);

    // La chica se sube aparte: mientras falta va la grande, sin guardarla para siempre.
    const get = (url: string) => app.inject({ url: `/api/photos/${ids[0]}${url}`, headers: { cookie: admin } });
    const SMALL = JPEG.subarray(0, 500);
    const thumbnail = (payload: Buffer) => app.inject({ method: "POST", url: `/api/photos/${ids[0]}/thumbnail`, payload, headers: { cookie: admin, "content-type": "image/jpeg" } });
    const missing = await get("?size=small");
    expect(missing.rawPayload.equals(JPEG)).toBe(true);
    expect(missing.headers["cache-control"]).not.toContain("immutable");
    expect((await thumbnail(Buffer.from("no es una foto"))).statusCode).toBe(400);
    expect((await thumbnail(SMALL)).statusCode).toBe(204);
    expect((await thumbnail(SMALL)).statusCode).toBe(404);
    const small = await get("?size=small");
    expect(small.rawPayload.equals(SMALL)).toBe(true);
    expect(small.headers["cache-control"]).toContain("immutable");
    expect((await get("")).rawPayload.equals(JPEG)).toBe(true);

    const [a, b, c] = ids;
    expect((await call("PATCH", `/products/${sku}`, { photos: [c, a] })).body.photos).toEqual([c, a]);
    expect((await call("GET", `/photos/${b}`)).status).toBe(404);
    const added = (await upload(sku)).body.id;
    expect((await find(sku)).photos).toEqual([c, a, added]);
    // Una foto que ya no está (o de otro artículo) no borra las demás.
    expect((await call("PATCH", `/products/${sku}`, { photos: [b] })).status).toBe(409);
    expect((await find(sku)).photos).toEqual([c, a, added]);
    expect((await call("PATCH", `/products/${sku}`, { photos: [] })).body.photos).toEqual([]);
  });

  it("rechaza lo que no es una foto, lo muy grande y lo que no existe", async () => {
    const sku = await product();
    expect((await upload(sku, Buffer.from("<svg onload=alert(1)>"))).status).toBe(400);
    expect((await upload(sku, Buffer.concat([JPEG, Buffer.alloc(2 * 1024 * 1024)]))).status).toBe(400);
    expect((await upload("NO-EXISTE")).status).toBe(404);
    expect((await upload(sku, JPEG, "")).status).toBe(401);
    // El límite general no cambió.
    expect((await call("POST", "/categories", { name: "x".repeat(70 * 1024) })).status).toBe(400);
  });
});

it("informa el último pedido para avisar de los nuevos", async () => {
  const before = (await call("GET", "/orders/latest")).body;
  const { id } = await order(await product(), 1);
  expect(id).toBeGreaterThan(before.order);
  expect((await call("GET", "/orders/latest")).body).toEqual({ order: id, inbox: 0 });
});

describe("pedidos", () => {
  it("reserva, descuenta al salir y devuelve al cancelar", async () => {
    const sku = await product({ centro: 5 });
    const { id, number, total } = await order(sku, 2);
    expect({ number, total }).toEqual({ number: `#${String(id).padStart(4, "0")}`, total: 201 });
    expect(await levels(sku)).toEqual([5, 2]);

    expect((await status(id, "dispatched")).body).toMatchObject({ status: "dispatched", stockOut: true });
    expect(await levels(sku)).toEqual([3, 0]);
    await status(id, "delivered");
    expect(await levels(sku)).toEqual([3, 0]);
    expect((await status(id, "confirmed")).status).toBe(409);
    expect((await call("PATCH", `/orders/${id}`, { items: [{ sku, quantity: 1 }] })).status).toBe(409);

    await status(id, "cancelled");
    expect(await levels(sku)).toEqual([5, 0]);
    expect((await status(id, "delivered")).status).toBe(409);
    const movements = (await call("GET", `/movements?sku=${sku}&storeId=`)).body;
    expect(movements.map((m: { quantity: number; balance: number }) => [m.quantity, m.balance])).toEqual([[2, 5], [-2, 3], [5, 5]]);
  });

  it("acepta un pedido sin stock, pero no lo deja salir", async () => {
    const sku = await product({ centro: 1 });
    const { id } = await order(sku, 2);
    expect(await levels(sku)).toEqual([1, 2]);
    expect(await status(id, "delivered")).toMatchObject({ status: 409, body: { error: "insufficient_stock" } });
    expect(await levels(sku)).toEqual([1, 2]);
    await status(id, "cancelled");
    expect(await levels(sku)).toEqual([1, 0]);
  });

  it("al editar uno reservado cambia la reserva y conserva el precio de venta", async () => {
    const sku = await product({ centro: 5, norte: 5 });
    const { id } = await order(sku, 2);
    await call("PATCH", `/products/${sku}`, { price: 999 });
    const edited = await call("PATCH", `/orders/${id}`, { items: [{ sku, quantity: 4 }], storeId: "norte", notes: " " });
    expect(edited.body).toMatchObject({ storeId: "norte", total: 402, notes: null, customerName: "Cliente" });
    expect([await levels(sku), await levels(sku, "norte")]).toEqual([[5, 0], [5, 4]]);
    expect((await call("PATCH", `/orders/${id}`, {})).status).toBe(200);
  });

  it("elige la primera tienda que cubre todo con lo disponible, o la preferida", async () => {
    const sku = await product({ centro: 3, norte: 4 });
    expect((await order(sku, 3)).storeId).toBe("centro");
    expect((await order(sku, 3)).storeId).toBe("norte");
    expect((await order(sku, 3)).storeId).toBe("centro");
  });

  it("no duplica: ni el mismo requestId a la vez, ni el mismo pedido de Pedix", async () => {
    const sku = await product({ centro: 5 });
    const body = orderBody(sku, 1);
    const [a, b] = await Promise.all([call("POST", "/orders", body), call("POST", "/orders", body)]);
    expect(a.body.id).toBe(b.body.id);

    const { requestId: _, ...data } = body;
    const pedix = { ...data, source: "pedix", externalRef: "1043", deliveryMethod: "pickup", paymentMethod: "mercado_pago" } as const;
    const first = await createOrder(db, pedix);
    expect((await createOrder(db, pedix)).id).toBe(first.id);
    expect(await levels(sku)).toEqual([5, 2]);
  });

  it("dos transiciones a la vez descuentan una sola vez", async () => {
    const sku = await product({ centro: 5 });
    const { id } = await order(sku, 2);
    const results = await Promise.all([status(id, "dispatched"), status(id, "dispatched"), status(id, "delivered")]);
    expect(results.some((r) => r.status === 200)).toBe(true);
    expect(await levels(sku)).toEqual([3, 0]);
  });

  it("cada variante se vende de su stock, y el del artículo es la suma", async () => {
    const sku = await product({ centro: 5 });
    const withVariants = await call("PATCH", `/products/${sku}`, { variants: [{ name: "Con esquineros" }, { name: "Bordado" }] });
    const [corners, embroidered] = withVariants.body.variants as { id: number; name: string; active: boolean }[];
    expect(withVariants.body.variants).toMatchObject([{ name: "Con esquineros", active: true }, { name: "Bordado", active: true }]);

    // Lo que había queda sin repartir hasta contarlo.
    expect(await variantLevels(sku)).toEqual([[0, 0], [0, 0]]);
    const split = [{ sku, quantity: 1 }, { sku, quantity: 3, variantId: corners!.id }, { sku, quantity: 1, variantId: embroidered!.id }];
    expect((await document({ type: "count", toStoreId: "centro", items: split })).status).toBe(200);
    expect(await levels(sku)).toEqual([5, 0]);

    // El artículo solo y cada variante, en su renglón (que se repitan lo prueba el test de bonificados).
    const items = [{ sku, quantity: 1 }, { sku, quantity: 2, variantId: corners!.id }];
    const { id, items: sold } = await order(sku, 1, { items });
    expect(sold).toMatchObject([{ variant: "", variantId: null, quantity: 1 }, { variant: "Con esquineros", variantId: corners!.id, quantity: 2 }]);
    expect(await levels(sku)).toEqual([5, 3]);
    expect(await variantLevels(sku)).toEqual([[3, 2], [1, 0]]);

    // Una variante de otro artículo no.
    const other = await product();
    expect((await call("PATCH", `/orders/${id}`, { items: [{ sku: other, quantity: 1, variantId: corners!.id }] })).status).toBe(400);

    // Al renombrarla, el pedido conserva el nombre con que se vendió; dos pueden intercambiar nombres.
    const swapped = [{ id: corners!.id, name: "Bordado" }, { id: embroidered!.id, name: "Con esquineros" }];
    expect((await call("PATCH", `/products/${sku}`, { variants: swapped })).body.variants).toMatchObject(swapped);
    const edited = await call("PATCH", `/orders/${id}`, { items: [...items, { sku, quantity: 1, variantId: embroidered!.id }] });
    expect(edited.body.items.map((i: { variant: string }) => i.variant)).toEqual(["", "Con esquineros", "Con esquineros"]);

    expect((await status(id, "dispatched")).status).toBe(200);
    expect(await levels(sku)).toEqual([1, 0]);
    expect(await variantLevels(sku)).toEqual([[1, 0], [0, 0]]);
    // Que sobre de una no alcanza para vender otra.
    const lacking = await order(sku, 1, { items: [{ sku, quantity: 1, variantId: embroidered!.id }] });
    expect((await status(lacking.id, "dispatched")).body).toMatchObject({ error: "insufficient_stock", message: `No alcanza el stock de ${sku} (Con esquineros).` });

    // Vendida no se borra: se desactiva.
    expect((await call("PATCH", `/products/${sku}`, { variants: [] })).body).toMatchObject({ error: "variant_in_use" });
    const off = await call("PATCH", `/products/${sku}`, { variants: swapped.map((v) => ({ ...v, active: false })) });
    expect(off.body.variants).toMatchObject([{ active: false }, { active: false }]);
    expect((await call("PATCH", `/products/${sku}`, { variants: [{ name: "A" }, { name: "a" }] })).status).toBe(400);
  });

  it("una variante puede tener su propio precio; sin él, vale el del artículo", async () => {
    const sku = await product({ centro: 5 });
    const [broken] = (await call("PATCH", `/products/${sku}`, { variants: [{ name: "Con detalles", price: 80 }] })).body.variants;
    expect(broken).toMatchObject({ price: 80 });
    // Sin mandar el precio, queda el que tenía.
    expect((await call("PATCH", `/products/${sku}`, { variants: [{ id: broken.id, name: "Con detalle" }] })).body.variants).toMatchObject([{ price: 80 }]);
    const { items } = await order(sku, 1, { items: [{ sku, quantity: 1 }, { sku, quantity: 1, variantId: broken.id }] });
    expect(items.map((i: { price: number }) => i.price)).toEqual([100.5, 80]);
    expect((await call("PATCH", `/products/${sku}`, { variants: [{ id: broken.id, name: "Con detalle", price: null }] })).body.variants).toMatchObject([{ price: null }]);
  });

  it("emite el remito una sola vez, aunque el POST vacío diga ser JSON", async () => {
    const { id } = await order(await product(), 1);
    const issue = () =>
      app.inject({ method: "POST", url: `/api/orders/${id}/remito`, headers: { cookie: admin, "content-type": "application/json" } });
    const first = (await issue()).json().remito;
    expect(first.number).toMatch(/^REM-/);
    expect((await issue()).json().remito).toEqual(first);
  });
});

describe("documentos de stock", () => {
  it("traslado: reserva, sale y entra; cancelado en camino vuelve al origen", async () => {
    const sku = await product({ centro: 5 });
    const transfer = { type: "transfer", fromStoreId: "centro", toStoreId: "norte", items: [{ sku, quantity: 3 }] };
    const both = async () => [await levels(sku), await levels(sku, "norte")];
    const move = (id: number, next: string) => call("POST", `/documents/${id}/status`, { status: next });

    const first = (await document(transfer)).body;
    expect(first).toMatchObject({ status: "pending", orderId: null, items: [{ sku, name: sku, quantity: 3 }] });
    expect(await both()).toEqual([[5, 3], [0, 0]]);
    expect((await document(transfer)).body.error).toBe("insufficient_stock");
    expect((await document({ type: "exit", fromStoreId: "centro", items: [{ sku, quantity: 3 }] })).status).toBe(409);
    await move(first.id, "in_transit");
    expect(await both()).toEqual([[2, 0], [0, 0]]);
    await move(first.id, "done");
    await move(first.id, "done");
    expect(await both()).toEqual([[2, 0], [3, 0]]);
    expect((await move(first.id, "cancelled")).status).toBe(409);

    const second = (await document({ ...transfer, items: [{ sku, quantity: 2 }] })).body;
    await move(second.id, "in_transit");
    await move(second.id, "cancelled");
    expect(await both()).toEqual([[2, 0], [3, 0]]);
  });

  it("el conteo fija el físico, también en cero", async () => {
    const sku = await product({ centro: 5 });
    const other = await product();
    await document({ type: "count", toStoreId: "centro", items: [{ sku, quantity: 0 }, { sku: other, quantity: 7 }] });
    expect([await levels(sku), await levels(other)]).toEqual([[0, 0], [7, 0]]);
  });

  it("los documentos mueven el stock de cada variante", async () => {
    const sku = await product({ centro: 5 });
    const [a, b] = (await call("PATCH", `/products/${sku}`, { variants: [{ name: "A" }, { name: "B" }] })).body.variants as { id: number }[];
    const line = (variant: { id: number } | undefined, quantity: number) => ({ sku, quantity, variantId: variant?.id });

    // Un ingreso dice de cuál es. Lo que no se repartió se cuenta para abajo, pero no crece.
    expect((await document({ type: "entry", toStoreId: "centro", items: [line(undefined, 1)] })).status).toBe(400);
    expect((await document({ type: "count", toStoreId: "centro", items: [line(undefined, 6)] })).status).toBe(400);
    const count = await document({ type: "count", toStoreId: "centro", items: [line(undefined, 0), line(a, 3), line(b, 2)] });
    expect(count.body.items).toMatchObject([{ variantId: a!.id, variant: "A", quantity: 3 }, { variant: "B" }, { variantId: null, variant: "", quantity: 0 }]);
    await document({ type: "entry", toStoreId: "centro", items: [line(a, 4)] });
    expect([await levels(sku), await variantLevels(sku)]).toEqual([[9, 0], [[7, 0], [2, 0]]]);

    // El total alcanza (9), pero de B hay 2.
    const transfer = (quantity: number) => document({ type: "transfer", fromStoreId: "centro", toStoreId: "norte", items: [line(b, quantity)] });
    expect((await transfer(3)).body).toMatchObject({ error: "insufficient_stock" });
    const { id } = (await transfer(2)).body;
    expect(await variantLevels(sku)).toEqual([[7, 0], [2, 2]]);
    for (const next of ["in_transit", "done"]) await call("POST", `/documents/${id}/status`, { status: next });
    expect([await variantLevels(sku), await variantLevels(sku, "norte")]).toEqual([[[7, 0], [0, 0]], [[0, 0], [2, 0]]]);
    expect((await call("GET", `/movements?sku=${sku}&storeId=norte`)).body).toMatchObject([{ variantId: b!.id, quantity: 2, balance: 2 }]);

    // Con movimientos no se borra; sin nada, sí.
    expect((await call("PATCH", `/products/${sku}`, { variants: [] })).body).toMatchObject({ error: "variant_in_use" });
    const kept = [{ id: a!.id, name: "A" }, { id: b!.id, name: "B" }];
    const added = await call("PATCH", `/products/${sku}`, { variants: [...kept, { name: "C" }] });
    expect(added.body.variants).toHaveLength(3);
    expect((await call("PATCH", `/products/${sku}`, { variants: kept })).body.variants).toHaveLength(2);
  });

  it("repetir una salida devuelve la misma aunque ya no alcance el stock", async () => {
    const sku = await product({ centro: 5 });
    const exit = { requestId: randomUUID(), type: "exit", fromStoreId: "centro", items: [{ sku, quantity: 4 }] };
    const [a, b] = await Promise.all([document(exit), document(exit)]);
    expect([a.status, b.status, a.body.id]).toEqual([200, 200, b.body.id]);
    expect(await levels(sku)).toEqual([1, 0]);
  });

  it("rechaza datos inválidos con el formato del contrato", async () => {
    const sku = await product();
    const line = { sku, quantity: 1 };
    for (const body of [
      { type: "entry", toStoreId: "centro", items: [line, line] },
      { type: "entry", toStoreId: "centro", items: [{ sku, quantity: 0 }] },
      { type: "entry", toStoreId: "no-existe", items: [line] },
      { type: "entry", toStoreId: "centro", items: [{ sku: "NO-EXISTE", quantity: 1 }] },
      { type: "transfer", fromStoreId: "centro", toStoreId: "centro", items: [line] },
    ]) {
      expect(await document(body)).toMatchObject({ status: 400, body: { error: "invalid_data", message: expect.any(String) } });
    }
  });
});

it("un código identifica a un solo artículo, sea SKU o código de fábrica", async () => {
  const sku = await product();
  const create = (body: object) => call("POST", "/products", { name: "x", price: 1, ...body });
  expect((await create({ sku })).status).toBe(409);
  expect((await create({ sku: "OTRO", barcode: sku.toLowerCase() })).status).toBe(409);
  expect((await create({ sku: "OTRO", barcode: "779" })).status).toBe(200);
  expect((await create({ sku: "779" })).status).toBe(409);
  expect((await call("PATCH", `/products/${sku}`, { barcode: "779" })).status).toBe(409);
  expect((await call("PATCH", "/products/OTRO", { barcode: null, active: false })).body).toMatchObject({ barcode: null, active: false });
});

describe("usuarios", () => {
  it("recuerda los tutoriales de cada cuenta", async () => {
    expect((await call("GET", "/auth/me")).body.tours).toEqual({ off: false, seen: [] });
    expect((await call("POST", "/auth/tours", { seen: "pedidos" })).body).toEqual({ off: false, seen: ["pedidos"] });
    expect((await call("POST", "/auth/tours", { seen: "pedidos", off: true })).body).toEqual({ off: true, seen: ["pedidos"] });
    expect((await call("POST", "/auth/tours", { seen: "../x" })).status).toBe(400);
    expect((await call("GET", "/auth/me")).body.tours).toEqual({ off: true, seen: ["pedidos"] });
    await call("POST", "/auth/tours", { off: false });
  });

  it("registro → aprobación → ingreso → desactivación", async () => {
    const ana = { name: "Ana", email: "Ana@example.com", password: "otra-clave-larga" };
    for (let i = 0; i < 2; i++) expect((await call("POST", "/auth/register", ana, "")).status).toBe(202);
    expect(await login(ana.email, "incorrecta")).toMatchObject({ status: 401, body: { error: "invalid_credentials" } });
    expect(await login("nadie@example.com", "incorrecta")).toMatchObject({ status: 401, body: { error: "invalid_credentials" } });
    expect(await login(ana.email, ana.password)).toMatchObject({ status: 403, body: { error: "pending_approval" } });

    const found = (await call("GET", "/users")).body.find((u: { name: string }) => u.name === "Ana");
    expect(found).not.toHaveProperty("passwordHash");
    await call("PATCH", `/users/${found.id}`, { status: "active" });
    const { cookie, body } = await login(ana.email, ana.password);
    expect(body).toMatchObject({ email: "ana@example.com", role: "operations" });
    expect((await call("GET", "/auth/me", undefined, cookie)).body.id).toBe(found.id);
    expect((await call("POST", "/stores", { name: "Sur" }, cookie)).status).toBe(403);
    expect((await call("PATCH", `/users/${found.id}`, { role: "admin" }, cookie)).status).toBe(403);

    // Cambiar la clave cierra las otras sesiones, no esta.
    const other = (await login(ana.email, ana.password)).cookie;
    const next = "clave-nueva-larga";
    expect((await call("POST", "/auth/password", { current: "no", next }, cookie)).status).toBe(400);
    expect((await call("POST", "/auth/password", { current: ana.password, next }, cookie)).status).toBe(204);
    expect((await call("GET", "/auth/me", undefined, other)).status).toBe(401);
    expect((await call("GET", "/auth/me", undefined, cookie)).status).toBe(200);

    await call("PATCH", `/users/${found.id}`, { status: "disabled" });
    expect((await call("GET", "/orders", undefined, cookie)).status).toBe(401);
    expect(await login(ana.email, next)).toMatchObject({ status: 403, body: { error: "disabled" } });

    const me = (await call("GET", "/auth/me")).body;
    expect((await call("PATCH", `/users/${me.id}`, { role: "operations" })).status).toBe(409);
  });

  it("con un vendedor asignado, solo existen sus pedidos", async () => {
    await call("POST", "/sellers", { name: "Propio", storeIds: ["centro"] });
    const sku = await product({ centro: 20 });
    const ajeno = await order(sku, 1);
    const propio = await order(sku, 1, { sellerId: "propio" });
    const dario = { name: "Dario", email: "dario@example.com", password: "clave-de-dario" };
    await call("POST", "/auth/register", dario, "");
    const { id } = (await call("GET", "/users")).body.find((u: { name: string }) => u.name === "Dario");
    const all = { orders: "edit", fulfillment: "edit", cancel: "edit", payments: "edit", sellers: "edit", reports: "view" };
    expect((await call("PATCH", `/users/${id}`, { status: "active", sellerId: "no-existe" })).status).toBe(400);
    expect((await call("PATCH", `/users/${id}`, { status: "active", sellerId: "propio", permissions: all })).body.sellerId).toBe("propio");
    const { cookie } = await login(dario.email, dario.password);
    const as = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown) => call(method, url, body, cookie);

    expect((await as("GET", "/orders")).body.map((o: { id: number }) => o.id)).toEqual([propio.id]);
    expect((await as("GET", `/orders?after=${propio.id}`)).body).toEqual([]);
    expect((await as("GET", "/orders/latest")).body.order).toBe(propio.id);
    expect((await as("GET", "/sellers")).body.map((s: { id: string }) => s.id)).toEqual(["propio"]);
    for (const res of [
      await as("PATCH", `/orders/${ajeno.id}`, { notes: "x" }),
      await as("POST", `/orders/${ajeno.id}/status`, { status: "cancelled" }),
      await as("POST", `/orders/${ajeno.id}/remito`),
      await as("PATCH", "/sellers/vendedor", { zone: "x" }),
      await as("DELETE", "/sellers/vendedor"),
    ]) expect(res.status).toBe(404);
    // El stock es de todos, pero no de qué pedido ajeno fue cada movimiento.
    await status(ajeno.id, "dispatched");
    await status(propio.id, "dispatched");
    expect((await as("GET", `/movements?sku=${sku}`)).status).toBe(403);
    await call("PATCH", `/users/${id}`, { permissions: { ...all, stock: "view" } });
    const orderIds = async (who: typeof as) => (await who("GET", `/movements?sku=${sku}`)).body.map((m: { orderId: number | null }) => m.orderId);
    expect(await orderIds(as)).toEqual([propio.id, null, null]);
    expect(await orderIds(call)).toEqual([propio.id, ajeno.id, null]);
    await call("PATCH", `/users/${id}`, { permissions: all });
    // Ni cargar para otro, ni pasarle uno propio, ni sumar vendedores.
    expect((await as("POST", "/orders", orderBody(sku, 1))).status).toBe(403);
    expect((await as("PATCH", `/orders/${propio.id}`, { sellerId: "vendedor" })).status).toBe(403);
    expect((await as("POST", "/sellers", { name: "Otro mas", storeIds: ["centro"] })).status).toBe(403);
    expect((await as("PATCH", `/orders/${propio.id}`, { notes: "x" })).body.notes).toBe("x");

    // Del resto del equipo ve el nombre, no el mail ni los permisos.
    const team = (await as("GET", "/users")).body as Record<string, unknown>[];
    expect(team.find((u) => u.id === id)).toHaveProperty("email");
    expect(team.filter((u) => u.id !== id && ("email" in u || "permissions" in u))).toEqual([]);

    // Borrar el vendedor no puede dejar al usuario viendo todo.
    await call("POST", "/sellers", { name: "Sin ventas", storeIds: ["centro"] });
    await call("PATCH", `/users/${id}`, { sellerId: "sin-ventas" });
    expect((await call("DELETE", "/sellers/sin-ventas")).status).toBe(409);
    await call("PATCH", `/users/${id}`, { sellerId: null });
    expect((await as("GET", "/orders")).body.length).toBeGreaterThan(1);
  });

  it("un pedido sin vendedor lo ve quien tiene esa opción", async () => {
    await call("POST", "/sellers", { name: "Suyo", storeIds: ["centro"] });
    const sku = await product({ norte: 20 });
    // Sin vendedor hay que decirlo; olvidarlo es un error.
    const { sellerId: _s, ...sinDato } = orderBody(sku, 1);
    expect((await call("POST", "/orders", sinDato)).status).toBe(400);
    const suelto = await order(sku, 2, { sellerId: null });
    // Sale de la tienda que lo tiene, sea de quien sea.
    expect(suelto).toMatchObject({ sellerId: null, storeId: "norte" });

    const eva = { name: "Eva", email: "eva@example.com", password: "clave-de-eva-1" };
    await call("POST", "/auth/register", eva, "");
    const { id } = (await call("GET", "/users")).body.find((u: { name: string }) => u.name === "Eva");
    const set = (body: object) => call("PATCH", `/users/${id}`, body);
    expect((await set({ status: "active", sellerId: "suyo", permissions: { orders: "edit", fulfillment: "edit" } })).body.seesUnassigned).toBe(true);
    const { cookie } = await login(eva.email, eva.password);
    const as = (method: "GET" | "POST" | "PATCH", url: string, body?: unknown) => call(method, url, body, cookie);
    const ids = async () => (await as("GET", "/orders")).body.map((o: { id: number }) => o.id);

    expect(await ids()).toEqual([suelto.id]);
    expect((await as("GET", "/orders/latest")).body.order).toBe(suelto.id);
    expect((await as("POST", "/orders", { ...orderBody(sku, 1), sellerId: null })).status).toBe(200);

    await set({ seesUnassigned: false });
    expect(await ids()).toEqual([]);
    expect((await as("GET", "/orders/latest")).body.order).toBe(0);
    expect((await as("PATCH", `/orders/${suelto.id}`, { notes: "x" })).status).toBe(404);
    expect((await as("POST", `/orders/${suelto.id}/status`, { status: "confirmed" })).status).toBe(404);
    expect((await as("POST", "/orders", { ...orderBody(sku, 1), sellerId: null })).status).toBe(403);

    // Se lo puede quedar, y desde ahí es suyo.
    await set({ seesUnassigned: true });
    expect((await as("PATCH", `/orders/${suelto.id}`, { sellerId: "suyo" })).body.sellerId).toBe("suyo");
    await set({ seesUnassigned: false });
    expect(await ids()).toEqual([suelto.id]);
    expect((await call("PATCH", `/orders/${suelto.id}`, { sellerId: null })).body.sellerId).toBeNull();
  });

  it("no pisa los artículos que otro cambió mientras se editaba", async () => {
    const sku = await product({ centro: 20 });
    const { id, items } = await order(sku, 1);
    const save = (quantity: number) => call("PATCH", `/orders/${id}`, { itemsBefore: items, items: [{ sku, quantity }] });
    expect((await save(2)).status).toBe(200);
    expect(await save(3)).toMatchObject({ status: 409, body: { error: "order_changed" } });
    expect((await call("GET", "/orders")).body.find((o: { id: number }) => o.id === id).items).toMatchObject([{ quantity: 2 }]);
  });

  it("permisos por módulo: sin acceso, ver y editar", async () => {
    const carla = { name: "Carla", email: "carla@example.com", password: "clave-de-carla" };
    await call("POST", "/auth/register", carla, "");
    const { id } = (await call("GET", "/users")).body.find((u: { name: string }) => u.name === "Carla");
    // Recién aprobada no tiene ningún módulo.
    expect((await call("PATCH", `/users/${id}`, { status: "active" })).body.permissions).toEqual({});
    const { cookie } = await login(carla.email, carla.password);
    const as = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown) => call(method, url, body, cookie);

    expect((await as("GET", "/orders")).status).toBe(403);
    expect((await as("GET", "/orders/latest")).status).toBe(403);
    expect((await as("GET", "/documents")).status).toBe(403);
    expect((await as("DELETE", "/sellers/vendedor")).status).toBe(403);
    expect((await as("POST", "/products", { sku: "CAR-1", name: "x" })).status).toBe(403);
    // El catálogo lo leen todos, pero sin precio.
    const sku = await product();
    expect((await as("GET", "/products")).body.find((p: { sku: string }) => p.sku === sku).price).toBeNull();

    const set = (permissions: object) => call("PATCH", `/users/${id}`, { permissions });
    expect((await set({ cualquiera: "edit" })).status).toBe(400);
    // Reportes no tiene "editar"; "none" no se guarda.
    expect((await set({ orders: "view", stock: "edit", reports: "edit", prices: "none" })).body.permissions).toEqual({
      orders: "view",
      stock: "edit",
      reports: "view",
    });
    expect((await as("GET", "/orders")).status).toBe(200);
    expect((await as("POST", "/orders", orderBody(sku, 1))).status).toBe(403);

    // Pedidos se reparte: mover por sus pasos, cancelar y los links de pago se dan aparte de cargar y editar.
    // El permiso se mira antes que el pedido: con permiso, el 999 inexistente da 404.
    const step = (next: string) => as("POST", "/orders/999/status", { status: next });
    await set({ orders: "edit" });
    expect((await step("confirmed")).status).toBe(403);
    expect((await step("cancelled")).status).toBe(403);
    expect((await as("POST", "/orders/999/remito")).status).toBe(403);
    expect((await as("GET", "/payments/links")).status).toBe(403);
    // Las acciones no tienen "ver".
    expect((await set({ orders: "view", fulfillment: "edit", cancel: "view" })).body.permissions).toEqual({ orders: "view", fulfillment: "edit" });
    expect((await step("confirmed")).status).toBe(404);
    expect((await step("cancelled")).status).toBe(403);
    await set({ cancel: "edit" });
    expect((await step("cancelled")).status).toBe(404);
    expect((await step("confirmed")).status).toBe(403);
    await set({ payments: "view" });
    expect((await as("GET", "/payments/links")).status).toBe(200);
    expect((await as("POST", "/payments/links", { orderId: 999 })).status).toBe(403);
    await set({ orders: "view", stock: "edit" });
    // Stock sin Precios: da de alta en 0 y cambia todo menos el precio.
    expect((await as("POST", "/products", { sku: "CAR-1", name: "Con precio", price: 10 })).status).toBe(403);
    expect((await as("POST", "/products", { sku: "CAR-1", name: "Sin precio" })).body).toMatchObject({ price: null, name: "Sin precio" });
    expect((await as("PATCH", "/products/CAR-1", { price: 50 })).status).toBe(403);
    expect((await as("PATCH", "/products/CAR-1", { minStock: 2 })).status).toBe(200);
    // Las variantes son de Stock; su precio, de Precios. Sin mandarlo, no lo toca.
    expect((await as("PATCH", "/products/CAR-1", { variants: [{ name: "Rota", price: 5 }] })).status).toBe(403);
    const [rota] = (await as("PATCH", "/products/CAR-1", { variants: [{ name: "Rota" }] })).body.variants;
    expect(rota).toMatchObject({ name: "Rota", price: null });
    expect((await as("PATCH", "/products/CAR-1", { variants: [{ id: rota.id, name: "Rota", price: null }] })).status).toBe(200);

    await set({ prices: "edit" });
    expect((await as("PATCH", "/products/CAR-1", { price: 50 })).body.price).toBe(50);
    expect((await as("PATCH", "/products/CAR-1", { price: 60, name: "Otro" })).status).toBe(403);
    expect((await as("POST", "/sellers", { name: "Nuevo", storeIds: ["centro"] })).status).toBe(403);
    expect((await as("PATCH", `/users/${id}`, { permissions: { orders: "edit" } })).status).toBe(403);

    // Vendedores se borran con su permiso; tiendas, solo un administrador.
    await call("POST", "/sellers", { name: "De paso", storeIds: ["centro"] });
    await set({ sellers: "edit" });
    expect((await as("PATCH", "/sellers/de-paso", { zone: "Sur" })).status).toBe(200);
    // Desactivar cancela pedidos: pide los dos permisos.
    expect((await as("PATCH", "/sellers/de-paso", { active: false })).status).toBe(403);
    await set({ sellers: "edit", cancel: "edit" });
    expect((await as("PATCH", "/sellers/de-paso", { active: false })).status).toBe(200);
    expect((await as("DELETE", "/sellers/de-paso")).status).toBe(204);
    expect((await as("DELETE", "/stores/norte")).status).toBe(403);
  });

  it("sin sesión todo da 401; en la base solo está el hash del token", async () => {
    for (const url of ["/auth/me", "/users", "/stores", "/sellers", "/products", "/orders", "/documents", "/movements", "/no-existe"]) {
      expect(await call("GET", url, undefined, "session=inventada")).toMatchObject({ status: 401, body: { error: "unauthenticated" } });
    }
    expect((await call("GET", "/no-existe")).status).toBe(404);
    const token = admin.slice("session=".length);
    expect((await db.select().from(sessions)).map((s) => s.tokenHash)).not.toContain(token);
  });

  it("frena los intentos contra un mail sin dejar afuera a quien ingresa desde otra conexión", async () => {
    const attempt = (password: string, ip: string) =>
      app.inject({ method: "POST", url: "/api/auth/login", payload: { ...ADMIN, password }, headers: { "x-forwarded-for": ip } });
    for (let i = 0; i < 10; i++) expect((await attempt("incorrecta", "203.0.113.9")).statusCode).toBe(401);
    expect((await attempt(ADMIN.password, "203.0.113.9")).statusCode).toBe(429);
    expect((await attempt(ADMIN.password, "198.51.100.7")).statusCode).toBe(200);
    // Agregar IPs inventadas adelante no da más intentos: cuenta la que puso Traefik.
    expect((await attempt(ADMIN.password, "192.0.2.1, 203.0.113.9")).statusCode).toBe(429);
  }, 30_000);

  it("acota los ingresos simultáneos de muchas conexiones y el tamaño de lo que se lee sin sesión", async () => {
    const attempts = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        app.inject({
          method: "POST",
          url: "/api/auth/login",
          payload: { email: "nadie@example.com", password: "x" },
          headers: { "x-forwarded-for": `198.51.100.${100 + i}` },
        }),
      ),
    );
    const total = (code: number) => attempts.filter((r) => r.statusCode === code).length;
    expect(total(429)).toBeGreaterThan(0);
    expect(total(401) + total(429)).toBe(30);
    expect((await login("nadie@example.com", "x".repeat(70_000))).body.message).toMatch(/No se pudo leer/);
  }, 30_000);

  it("rechaza cambios pedidos desde otro sitio u otro subdominio", async () => {
    const { id } = await order(await product(), 1);
    const remito = (site: string) =>
      app.inject({ method: "POST", url: `/api/orders/${id}/remito`, headers: { cookie: admin, "sec-fetch-site": site } });
    expect((await remito("same-site")).statusCode).toBe(403);
    expect((await remito("same-origin")).statusCode).toBe(200);
  });

  it("la clave que pone el administrador gana sobre un cambio en curso", async () => {
    const user = { name: "Beto", email: "beto@example.com", password: "clave-comprometida" };
    await call("POST", "/auth/register", user, "");
    const { id } = (await call("GET", "/users")).body.find((u: { name: string }) => u.name === "Beto");
    await call("PATCH", `/users/${id}`, { status: "active" });
    const { cookie } = await login(user.email, user.password);
    await Promise.all([
      call("POST", "/auth/password", { current: user.password, next: "clave-del-intruso" }, cookie),
      call("PATCH", `/users/${id}`, { password: "clave-del-admin" }),
    ]);
    expect((await login(user.email, "clave-del-admin")).status).toBe(200);
  });
});

it("datos de muestra: 45 pedidos en el pasado, con un faltante que otra tienda cubre", async () => {
  expect(() => cargarConfig({ NODE_ENV: "production", DATABASE_URL: "postgres://a:b@c/d", SEED_DEMO: "true" })).toThrow(/SEED_DEMO/);
  const fresh = await crearDbDePrueba();
  try {
    await seedDemo(fresh.db);
    await seedDemo(fresh.db);
    const demo = await crearApp({ verificar: sinConfigurar, destino: { recibir: async () => ({ result: "failed", error: "prueba" }) }, db: fresh.db });
    await ensureAdmin(fresh.db, ADMIN.email, ADMIN.password);
    const session = await demo.inject({ method: "POST", url: "/api/auth/login", payload: ADMIN });
    const get = async (url: string) =>
      (await demo.inject({ url: `/api${url}`, headers: { cookie: String(session.headers["set-cookie"]) } })).json();

    const orders: { status: string; createdAt: string }[] = await get("/orders");
    expect(orders).toHaveLength(45);
    expect(new Set(orders.map((o) => o.status)).size).toBe(5);
    const documents: { status: string; createdAt: string }[] = await get("/documents");
    expect(documents.map((d) => d.status).sort()).toEqual(["done", "done", "done", "in_transit", "pending"]);
    const movements: { createdAt: string }[] = await get("/movements");
    const newest = Math.max(...[...orders, ...documents, ...movements].map((r) => Date.parse(r.createdAt)));
    expect(newest).toBeLessThan(Date.now() - 3_600_000);

    const headboard = (await get("/products")).find((p: { sku: string }) => p.sku === "RES-140");
    expect(headboard.stock).toEqual([
      { storeId: "deposito-central", onHand: 12, reserved: 0 },
      { storeId: "local-carlos-paz", onHand: 0, reserved: 0 },
      { storeId: "local-rio-cuarto", onHand: 0, reserved: 2 },
    ]);
    expect((await fresh.db.select().from(users)).filter((u) => u.status === "active")).toHaveLength(1);
  } finally {
    await fresh.cerrar();
  }
}, 60_000);
