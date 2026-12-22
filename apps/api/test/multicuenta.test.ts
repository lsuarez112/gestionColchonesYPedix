import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearApp } from "../src/app.ts";
import type { Db } from "../src/db/client.ts";
import { salesOrders } from "../src/db/schema.ts";
import { ensureAdmin } from "../src/modules/manager/auth.ts";
import { presentationKey } from "../src/modules/pedix/inbox.ts";
import { crearRepositorioPedidos } from "../src/modules/pedix/orders.repository.ts";
import { crearDbDePrueba } from "./db.ts";
import { armarPush, pedidoDeEjemplo } from "./ejemplos.ts";

let db: Db;
let cerrar: () => Promise<void>;
let app: Awaited<ReturnType<typeof crearApp>>;
let cookie: string;

async function call(method: "GET" | "POST" | "PATCH", url: string, body?: unknown) {
  const res = await app.inject({ method, url: `/api${url}`, payload: body as object, headers: { cookie } });
  return { status: res.statusCode, body: res.body ? res.json() : undefined };
}
let mensajes = 0;
/** Un push del webhook con el pedido de ejemplo y los cambios dados. */
async function push(cambios: object = {}, messageId = `m-${++mensajes}`) {
  const res = await app.inject({
    method: "POST",
    url: "/webhooks/pedix",
    headers: { authorization: "Bearer prueba" },
    payload: armarPush({ messageId, afterData: { ...pedidoDeEjemplo, ...cambios } }),
  });
  expect(res.statusCode).toBe(200);
  return res.json();
}
const pedidos = async () => (await call("GET", "/orders")).body;
const bandeja = async () => (await call("GET", "/pedix/inbox")).body;

beforeEach(async () => {
  ({ db, cerrar } = await crearDbDePrueba());
  app = await crearApp({ verificar: async () => ({ ok: true }), destino: crearRepositorioPedidos(db), db });
  await ensureAdmin(db, "jefa@example.com", "clave-de-prueba");
  const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "jefa@example.com", password: "clave-de-prueba" } });
  cookie = String(login.headers["set-cookie"]).split(";")[0]!;
  await call("POST", "/stores", { name: "Centro" });
  for (const [sku, price] of [["COL-140", 1000], ["PRO-IMP", 500]]) await call("POST", "/products", { sku, name: sku, price });
  await call("POST", "/sellers", { name: "Uno", storeIds: ["centro"], pedixEstablishmentId: "cuenta-1", adminUrl: "https://admin.pedix.app/" });
  await call("POST", "/sellers", { name: "Dos", storeIds: ["centro"], pedixEstablishmentId: "cuenta-2" });
});
afterEach(() => cerrar());

describe("webhook multicuenta", () => {
  it("cada pedido va al vendedor de su cuenta, aunque tengan el mismo número", async () => {
    expect(await push({ establishmentId: "cuenta-1" })).toMatchObject({ result: "created", gestor: { status: "imported", number: "#0001", seller: "Uno" } });
    expect((await push({ establishmentId: "cuenta-2" })).gestor).toMatchObject({ status: "imported", seller: "Dos" });

    const todos = await pedidos();
    expect(todos.map((o: { sellerId: string; externalRef: string }) => [o.sellerId, o.externalRef]).sort()).toEqual([["dos", "1043"], ["uno", "1043"]]);
    expect(todos[0]).toMatchObject({
      source: "pedix",
      status: "pending",
      storeId: "centro",
      customerName: "Cliente De Prueba",
      customerAddress: "Calle Falsa 123",
      deliveryMethod: "delivery",
      paymentMethod: "mercado_pago",
      createdAt: pedidoDeEjemplo.created,
      // El envío es un renglón más: el total coincide con el de Pedix.
      shippingCost: 8000,
      total: 539900,
      externalTotal: 539900,
    });
    // Queda el link para ver todo en Pedix (sin cuenta de admin cargada, no hay).
    const de = (sellerId: string) => todos.find((o: { sellerId: string }) => o.sellerId === sellerId);
    expect(de("uno").externalUrl).toBe("https://admin.pedix.app/pedidos/1043");
    expect(de("dos").externalUrl).toBeNull();
    // El vendedor se puede corregir aunque haya llegado de Pedix.
    await call("POST", "/sellers", { name: "Tres", storeIds: ["centro"] });
    expect((await call("PATCH", `/orders/${de("uno").id}`, { sellerId: "tres" })).body).toMatchObject({ sellerId: "tres", source: "pedix" });
    // Salvo a uno que ya tiene ese mismo número de Pedix.
    expect(await call("PATCH", `/orders/${de("dos").id}`, { sellerId: "tres" })).toMatchObject({ status: 409, body: { error: "external_ref_taken" } });
    // Cada dato en su campo: la nota de entrega, las opciones del renglón; la del equipo queda libre.
    expect(todos[0].deliveryNote).toMatch(/Tocar timbre/);
    expect(todos[0].items[0].details).toMatch(/Funda/);
    expect(todos[0].notes).toBeNull();
    expect((await bandeja()).orders).toEqual([]);
  });

  it("reentregas, también simultáneas, y cambios posteriores no duplican el pedido", async () => {
    await Promise.all([1, 2, 3].map(() => push({ establishmentId: "cuenta-1" }, "repetido")));
    expect(await push({ establishmentId: "cuenta-1" }, "repetido")).toMatchObject({ result: "duplicate", gestor: { status: "existing", number: "#0001" } });
    const cambio = await push({ establishmentId: "cuenta-1", observations: "otra" });
    expect(cambio).toMatchObject({ result: "updated", gestor: { status: "existing" } });
    expect(cambio.message).toContain("no se modificó");
    expect(await pedidos()).toHaveLength(1);
  });

  it("una cuenta sin vendedor espera en la bandeja y entra al configurarla", async () => {
    const r = await push({ establishmentId: "cuenta-3" });
    expect(r.gestor).toMatchObject({ status: "unresolved", problems: [expect.stringContaining("cuenta-3")] });
    expect(await pedidos()).toEqual([]);
    expect((await bandeja()).orders).toMatchObject([{ establishmentId: "cuenta-3", sellerId: null, pedixOrderId: "1043", total: 539900 }]);

    await call("POST", "/sellers", { name: "Tres", storeIds: ["centro"] });
    expect((await call("PATCH", "/sellers/tres", { pedixEstablishmentId: " cuenta-3 " })).body.pedixEstablishmentId).toBe("cuenta-3");
    expect(await pedidos()).toMatchObject([{ sellerId: "tres" }]);
    expect((await bandeja()).orders).toEqual([]);
  });

  it("los pedidos de un vendedor desactivado esperan en la bandeja y entran al reactivarlo", async () => {
    await call("PATCH", "/sellers/uno", { active: false });
    const { gestor } = await push({ establishmentId: "cuenta-1" });
    expect(gestor).toMatchObject({ status: "unresolved" });
    expect(gestor.problems).toContain("Uno está desactivado.");
    expect(await pedidos()).toHaveLength(0);
    expect((await call("PATCH", "/sellers/uno", { active: true })).status).toBe(200);
    expect((await bandeja()).orders.flatMap((o: { problems: string[] }) => o.problems)).not.toContain("Uno está desactivado.");
  });

  it("una cuenta no puede ser de dos vendedores", async () => {
    expect(await call("PATCH", "/sellers/dos", { pedixEstablishmentId: "cuenta-1" })).toMatchObject({ status: 409, body: { error: "account_taken" } });
    expect((await call("POST", "/sellers", { name: "Otro", storeIds: ["centro"], pedixEstablishmentId: "cuenta-1" })).status).toBe(409);
    expect((await call("PATCH", "/sellers/uno", { pedixEstablishmentId: "cuenta-1" })).status).toBe(200);
    // Vacía se puede repetir: son vendedores sin Pedix.
    for (const id of ["uno", "dos"]) expect((await call("PATCH", `/sellers/${id}`, { pedixEstablishmentId: "" })).status).toBe(200);
  });

  it("el vínculo de un artículo es de una cuenta, se recuerda y destraba los demás pedidos", async () => {
    const cartItems = [{ productId: "xYz1", productName: "Colchón", price: 900, qty: 2 }];
    await push({ id: 1, establishmentId: "cuenta-1", cartItems });
    await push({ id: 2, establishmentId: "cuenta-1", cartItems });
    await push({ id: 3, establishmentId: "cuenta-2", cartItems });
    const { orders } = await bandeja();
    expect(orders).toHaveLength(3);
    const primero = orders.find((o: { pedixOrderId: string }) => o.pedixOrderId === "1");
    expect(primero.items).toEqual([{ productId: "xYz1", presentation: "", name: "Colchón", quantity: 2, sku: null, variantId: null }]);

    expect((await call("POST", `/pedix/inbox/${primero.id}/import`)).status).toBe(409);
    expect((await call("POST", `/pedix/inbox/${primero.id}/import`, { links: [{ productId: "ajeno", sku: "COL-140" }] })).status).toBe(404);
    expect((await call("POST", `/pedix/inbox/${primero.id}/import`, { links: [{ productId: "xYz1", sku: "NO-HAY" }] })).status).toBe(400);
    expect((await call("POST", `/pedix/inbox/${primero.id}/import`, { links: [{ productId: "xYz1", sku: "COL-140" }] })).body.status).toBe("imported");
    expect((await pedidos()).map((o: { externalRef: string }) => o.externalRef).sort()).toEqual(["1", "2"]);
    expect((await bandeja()).orders).toMatchObject([{ pedixOrderId: "3", establishmentId: "cuenta-2" }]);

    expect((await push({ id: 4, establishmentId: "cuenta-1", cartItems })).gestor.status).toBe("imported");
    const [link] = (await call("GET", "/pedix/links")).body;
    expect(link).toMatchObject({ sellerId: "uno", sku: "COL-140", name: "Colchón" });
    expect((await call("POST", "/pedix/links/remove", link)).status).toBe(204);
    expect((await push({ id: 5, establishmentId: "cuenta-1", cartItems })).gestor.status).toBe("unresolved");
  });

  it("con presentación no alcanza el código: cada una se vincula aparte", async () => {
    const item = (selectedPresentation: object) => ({ productId: "COL-140", productName: "Colchón", price: 1, qty: 1, selectedPresentation });
    const r = await push({ establishmentId: "cuenta-1", cartItems: [item({ id: "a", name: "140" }), item({ id: "b", name: "160" })] });
    expect(r.gestor.problems).toEqual(['Falta vincular el artículo "Colchón · 140".', 'Falta vincular el artículo "Colchón · 160".']);
  });

  it("cada presentación puede ir a una variante del mismo artículo", async () => {
    const [plain] = (await call("PATCH", "/products/COL-140", { variants: [{ name: "Con esquineros" }] })).body.variants;
    const item = (selectedPresentation: object) => ({ productId: "x1", productName: "Colchón", price: 10, qty: 1, selectedPresentation });
    await push({ establishmentId: "cuenta-1", cartItems: [item({ id: "a", name: "Liso" }), item({ id: "b", name: "Esquinas" })] });
    const [pending] = (await bandeja()).orders;
    expect((await call("POST", "/products", { sku: "OTRO", name: "Otro" })).status).toBe(200);
    const wrong = [{ productId: "x1", presentation: "b", sku: "OTRO", variantId: plain.id }];
    expect((await call("POST", `/pedix/inbox/${pending.id}/import`, { links: wrong })).status).toBe(400);
    const links = [
      { productId: "x1", presentation: "a", sku: "COL-140" },
      { productId: "x1", presentation: "b", sku: "COL-140", variantId: plain.id },
    ];
    expect((await call("POST", `/pedix/inbox/${pending.id}/import`, { links })).body.status).toBe("imported");
    expect((await pedidos())[0].items).toMatchObject([
      { sku: "COL-140", variant: "", quantity: 1 },
      { sku: "COL-140", variant: "Con esquineros", variantId: plain.id, quantity: 1 },
    ]);
  });

  it("junta los renglones repetidos sin cambiar el total", async () => {
    await push({ establishmentId: "cuenta-1", cartItems: [{ productId: "COL-140", price: 100, qty: 1 }, { productId: "col-140", price: 200, qty: 3 }] });
    expect((await pedidos())[0]).toMatchObject({ total: 700 + 8000, shippingCost: 8000, items: [{ sku: "COL-140", quantity: 4, price: 175 }] });
  });

  it("no adivina un medio de pago ni una cantidad", async () => {
    const r = await push({ establishmentId: "cuenta-1", paymentMethod: "CRIPTO", cartItems: [{ productId: "COL-140", price: 1, qty: 0.5 }] });
    expect(r.gestor.problems).toHaveLength(2);
    expect(await db.select().from(salesOrders)).toEqual([]);
  });

  it("un artículo nuevo con el código de Pedix destraba el pedido, y lo descartado no vuelve", async () => {
    const cartItems = [{ productId: "NUEVO-1", price: 1, qty: 1 }];
    await push({ id: 1, establishmentId: "cuenta-1", cartItems });
    await push({ id: 2, establishmentId: "cuenta-1", cartItems }, "descartado");
    const segundo = (await bandeja()).orders.find((o: { pedixOrderId: string }) => o.pedixOrderId === "2");
    expect((await call("POST", `/pedix/inbox/${segundo.id}/dismiss`)).status).toBe(204);
    await call("POST", "/products", { sku: "NUEVO-1", name: "Nuevo" });
    expect((await pedidos()).map((o: { externalRef: string }) => o.externalRef)).toEqual(["1"]);
    expect((await push({ id: 2, establishmentId: "cuenta-1", cartItems }, "descartado")).gestor.status).toBe("dismissed");
  });

  it("si el vendedor cambia de cuenta y se repite un número, no confunde los pedidos", async () => {
    await push({ establishmentId: "cuenta-1" });
    await call("PATCH", "/sellers/uno", { pedixEstablishmentId: "cuenta-nueva" });
    expect((await push({ establishmentId: "cuenta-nueva" })).gestor.problems[0]).toContain("ya tiene otro pedido");
  });

  it("muestra los mensajes que no se pudieron leer y pide permiso de pedidos", async () => {
    expect((await push({ id: undefined })).result).toBe("failed");
    expect((await bandeja()).unreadable).toMatchObject([{ error: expect.stringContaining("afterData.id") }]);
    cookie = "";
    expect((await call("GET", "/pedix/inbox")).status).toBe(401);
  });
});

it("la presentación se identifica por id, nombre o contenido", () => {
  expect([null, undefined, "", {}, "160", { id: 7, name: "x" }, { name: "x" }, { medida: 1 }].map(presentationKey)).toEqual(["", "", "", "", "160", "7", "x", '{"medida":1}']);
});
