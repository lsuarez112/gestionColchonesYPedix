import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearApp } from "../src/app.ts";
import type { Db } from "../src/db/client.ts";
import { salesOrders, users } from "../src/db/schema.ts";
import { ensureAdmin } from "../src/modules/manager/auth.ts";
import { hashPassword } from "../src/modules/manager/auth.ts";
import { customFieldLines } from "../src/modules/pedix/customFields.ts";
import { presentationKey } from "../src/modules/pedix/inbox.ts";
import { crearRepositorioPedidos } from "../src/modules/pedix/orders.repository.ts";
import { crearDbDePrueba } from "./db.ts";
import { armarPush, ejemploDePedix, pedidoDeEjemplo } from "./ejemplos.ts";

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
/** Sigue la prueba con un usuario que solo ve los pedidos de ese vendedor. */
async function comoUsuarioDe(sellerId: string) {
  const account = { email: `${sellerId}@example.com`, password: "clave-de-prueba" };
  await db.insert(users).values({ name: sellerId, email: account.email, passwordHash: await hashPassword(account.password), role: "operations", status: "active", permissions: { orders: "edit" }, sellerId });
  const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: account });
  cookie = String(login.headers["set-cookie"]).split(";")[0]!;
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
    expect(cambio.message).toContain("se actualizaron el pago y el total");
    expect(await pedidos()).toHaveLength(1);
  });

  it("el pedido de una cuenta sin vendedor entra igual, y al vincularla pasa a ser suyo", async () => {
    const r = await push({ establishmentId: "cuenta-3" });
    expect(r.gestor).toMatchObject({ status: "imported", seller: null });
    expect(r.message).toContain("sin vendedor");
    // El mismo número en otra cuenta sin vendedor es otro pedido; repetido, el mismo.
    expect((await push({ establishmentId: "cuenta-4" })).gestor.number).toBe("#0002");
    expect((await push({ establishmentId: "cuenta-4" })).gestor).toMatchObject({ status: "existing", number: "#0002", seller: null });
    expect(await pedidos()).toMatchObject([{ sellerId: null, storeId: "centro" }, { sellerId: null, storeId: "centro" }]);
    expect((await bandeja()).accounts.sort()).toEqual(["cuenta-3", "cuenta-4"]);

    // Con un artículo sin vincular espera en la bandeja, y se resuelve sin tener vendedor.
    await push({ id: 7, establishmentId: "cuenta-3", cartItems: [{ productId: "raro", productName: "Raro", price: 1, qty: 1 }] });
    const [raro] = (await bandeja()).orders;
    expect(raro).toMatchObject({ sellerId: null, pedixOrderId: "7" });
    expect((await call("POST", `/pedix/inbox/${raro.id}/import`, { links: [{ productId: "raro", sku: "COL-140" }] })).body).toMatchObject({ status: "imported", seller: null });

    await call("POST", "/sellers", { name: "Tres", storeIds: ["centro"] });
    expect((await call("PATCH", "/sellers/tres", { pedixEstablishmentId: " cuenta-3 " })).body.pedixEstablishmentId).toBe("cuenta-3");
    expect((await pedidos()).map((o: { sellerId: string | null }) => o.sellerId)).toEqual(expect.arrayContaining(["tres", "tres", null]));
    expect(await bandeja()).toMatchObject({ orders: [], accounts: ["cuenta-4"] });
  });

  it("el simulador crea el pedido como el webhook, sin tapar al verdadero, y se puede borrar", async () => {
    const simular = (body: unknown) => call("POST", "/pedix/simulate", body);
    const real = { ...pedidoDeEjemplo, establishmentId: "cuenta-1" };
    // El pedido solo, el contenido del mensaje y el push entero de Pub/Sub dan lo mismo.
    expect((await simular(real)).body).toMatchObject({ result: "created", gestor: { status: "imported", number: "#0001", seller: "Uno" } });
    expect((await simular({ afterData: real })).body).toMatchObject({ result: "updated", gestor: { status: "existing", number: "#0001" } });
    expect((await simular(armarPush({ messageId: "m-real", afterData: real }))).body).toMatchObject({ gestor: { status: "existing", number: "#0001" } });
    expect((await pedidos())[0]).toMatchObject({ externalRef: "PRUEBA-1043", externalUrl: null });
    expect(await push({ establishmentId: "cuenta-1" }, "m-real")).toMatchObject({ result: "created", gestor: { status: "imported", number: "#0002" } });

    // Lo que no se entiende se informa, no se rompe.
    expect((await simular({ hola: 1 })).body).toMatchObject({ result: "failed", error: expect.stringContaining("afterData.id") });
    expect((await simular({ message: { data: "¿?" } })).body).toMatchObject({ result: "failed" });
    expect((await simular([1])).status).toBe(400);

    // Una prueba despachada movió stock: queda.
    await simular({ ...real, id: "b" });
    const entrada = { requestId: crypto.randomUUID(), type: "entry", toStoreId: "centro", items: ["COL-140", "PRO-IMP"].map((sku) => ({ sku, quantity: 5 })) };
    expect((await call("POST", "/documents", entrada)).status).toBe(200);
    expect((await call("POST", "/orders/3/status", { status: "dispatched" })).status).toBe(200);
    await simular({ ...real, id: "c", cartItems: [{ productId: "raro", price: 1, qty: 1 }] });
    expect((await bandeja()).orders).toHaveLength(1);
    expect((await call("POST", "/pedix/simulate/clear")).body).toEqual({ deleted: 1, kept: 1 });
    expect((await pedidos()).map((o: { externalRef: string }) => o.externalRef).sort()).toEqual(["1043", "PRUEBA-b"]);
    expect(await bandeja()).toMatchObject({ orders: [], unreadable: [] });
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
    await push({ establishmentId: "cuenta-1", finalAmount: 8700, cartItems: [{ productId: "COL-140", price: 100, qty: 1 }, { productId: "col-140", price: 200, qty: 3 }] });
    expect((await pedidos())[0]).toMatchObject({ total: 700 + 8000, shippingCost: 8000, items: [{ sku: "COL-140", quantity: 4, price: 175 }] });
  });

  it("no adivina una cantidad", async () => {
    const r = await push({ establishmentId: "cuenta-1", cartItems: [{ productId: "COL-140", price: 1, qty: 0.5 }] });
    expect(r.gestor.problems).toHaveLength(1);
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

  it("vincula desde una sola vez productos de varios pedidos y cuentas, aunque falten otros", async () => {
    const raro = (productId: string) => ({ productId, productName: productId, price: 10, qty: 1 });
    await push({ id: 1, establishmentId: "cuenta-1", cartItems: [raro("a")] });
    await push({ id: 2, establishmentId: "cuenta-1", cartItems: [raro("a"), raro("b")] });
    await push({ id: 3, establishmentId: "cuenta-2", cartItems: [raro("a")] });

    const link = (establishmentId: string, productId: string) => ({ establishmentId, productId, sku: "COL-140" });
    expect((await call("POST", "/pedix/links", { links: [] })).status).toBe(400);
    expect((await call("POST", "/pedix/links", { links: [link("cuenta-1", "a"), link("cuenta-2", "b")] })).status).toBe(404);
    // Si uno no va, no se guarda ninguno.
    expect((await call("GET", "/pedix/links")).body).toEqual([]);
    expect((await call("POST", "/pedix/links", { links: [link("cuenta-1", "a"), link("cuenta-2", "a")] })).body).toEqual({ imported: ["#0001", "#0002"] });
    expect((await bandeja()).orders).toMatchObject([{ pedixOrderId: "2", problems: ['Falta vincular el artículo "b".'] }]);
    expect((await call("POST", "/pedix/links", { links: [link("cuenta-1", "b")] })).body).toEqual({ imported: ["#0003"] });

    // Un usuario de un vendedor no vincula lo de otra cuenta.
    await push({ id: 4, establishmentId: "cuenta-2", cartItems: [raro("c")] });
    await comoUsuarioDe("uno");
    expect((await call("POST", "/pedix/links", { links: [link("cuenta-2", "c")] })).status).toBe(404);
  });

  it("devuelve el mensaje entero de un pedido, de uno en espera y de uno ilegible, y a cada uno lo suyo", async () => {
    const campos = { customFields: [{ label: "DNI", value: "30111222" }], campoNuevo: { algo: 1 } };
    await push({ establishmentId: "cuenta-1", ...campos });
    await push({ establishmentId: "cuenta-2", id: 77, cartItems: [{ productId: "raro", productName: "Raro", price: 1, qty: 1 }] });
    await push({ id: undefined });
    const [order] = await pedidos();
    const { orders: [pending], unreadable: [broken] } = await bandeja();

    const [message] = (await call("GET", `/pedix/messages?order=${order.id}`)).body;
    const json = JSON.parse(message.json);
    expect(json.message).toMatchObject({ messageId: expect.any(String), attributes: { provider: "pedix" }, data: { accountDetails: {}, integration: {} } });
    // Igual a lo que mandó Pedix, con lo que el gestor no usa y las fechas como venían.
    expect(json.message.data.afterData).toEqual({ ...pedidoDeEjemplo, establishmentId: "cuenta-1", ...campos });
    expect(JSON.parse((await call("GET", `/pedix/messages?inbox=${pending.id}`)).body[0].json).message.data.afterData.id).toBe(77);
    expect((await call("GET", `/pedix/messages?event=${broken.id}`)).body[0]).toMatchObject({ id: broken.id, error: expect.stringContaining("afterData.id") });
    expect((await call("GET", "/pedix/messages")).status).toBe(400);
    expect((await call("GET", "/pedix/messages?order=999")).status).toBe(404);

    await comoUsuarioDe("uno");
    const own = await call("GET", `/pedix/messages?order=${order.id}`);
    expect(Object.keys(JSON.parse(own.body[0].json).message.data)).toEqual(["beforeData", "afterData"]);
    await comoUsuarioDe("dos");
    expect((await call("GET", `/pedix/messages?order=${order.id}`)).status).toBe(404);
    expect((await call("GET", `/pedix/messages?inbox=${pending.id}`)).status).toBe(200);
    expect((await call("GET", `/pedix/messages?event=${broken.id}`)).status).toBe(404);
  });

  it("los campos propios de la tienda quedan como comentario del pedido", async () => {
    await push({ customFields: [{ id: "x1", label: "¿Piso?", value: "3° B" }, { label: "Ascensor", value: true }, { label: "Otro", value: "" }] });
    await push({ id: 2, observations: "", customFields: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } } });
    const [segundo, primero] = await pedidos();
    expect(primero.deliveryNote).toBe("Tocar timbre\n¿Piso?: 3° B\nAscensor: Sí");
    expect(segundo.deliveryNote).toBeNull();
  });

  it("muestra los mensajes que no se pudieron leer y pide permiso de pedidos", async () => {
    expect((await push({ id: undefined })).result).toBe("failed");
    expect((await bandeja()).unreadable).toMatchObject([{ error: expect.stringContaining("afterData.id") }]);
    cookie = "";
    expect((await call("GET", "/pedix/inbox")).status).toBe(401);
  });
});

describe("mensajes reales de Pedix", () => {
  const cuenta = "cuenta-1";
  let n = 0;
  /** Un evento del mismo pedido, con el documentId de Pedix y publicado después que el anterior. */
  const evento = async (eventType: string, cambios: object | null = {}, extra: object = {}) => {
    const pedido = { ...ejemploDePedix, establishmentId: cuenta, ...cambios };
    const res = await app.inject({
      method: "POST",
      url: "/webhooks/pedix",
      headers: { authorization: "Bearer prueba" },
      payload: armarPush({
        messageId: `real-${++n}`,
        eventType,
        documentId: "Fh3kPq9",
        afterData: cambios && pedido,
        beforeData: eventType === "create" ? undefined : pedido,
        publishTime: new Date(Date.parse(ejemploDePedix.created) + n * 1000).toISOString(),
        ...extra,
      }),
    });
    expect(res.statusCode).toBe(200);
    return res.json();
  };
  beforeEach(async () => {
    for (const sku of ["COL-2P", "FUN-IMP", "ALM-01"]) await call("POST", "/products", { sku, name: sku, price: 1 });
  });

  it("el ejemplo que mandaron entra solo, con sus precios, el cupón y el total a cobrar", async () => {
    expect(await evento("create")).toMatchObject({ result: "created", pedixOrderId: "1179", gestor: { status: "imported", seller: "Uno" } });
    const [pedido] = await pedidos();
    expect(pedido).toMatchObject({
      externalRef: "1179",
      paymentMethod: "mercado_pago",
      shippingCost: 8000,
      adjustment: -25900,
      total: 241100,
      externalTotal: 241100,
      externalPaymentStatus: "PENDING",
      externalPaid: 0,
      notes: "En Pedix: cupón HOGAR10 -$25.900.",
      items: [
        { sku: "COL-2P", quantity: 1, price: 220000, details: null },
        { sku: "FUN-IMP", quantity: 1, price: 15000, details: "Para Colchón de espuma · 2 plazas" },
        { sku: "ALM-01", quantity: 2, price: 12000 },
      ],
    });
  });

  it("sin los SKU en el catálogo se vincula, y la opción desconocida se suma al precio", async () => {
    const sinSku = JSON.parse(JSON.stringify(ejemploDePedix.cartItems).replace("COL-2P", "OTRO-1").replace("FUN-IMP", "OTRO-2"));
    sinSku[0].qty = 2;
    const r = await evento("create", { cartItems: sinSku });
    expect(r.gestor.problems).toEqual(['Falta vincular el artículo "Colchón de espuma · 2 plazas".']);
    const [{ id, items }] = (await bandeja()).orders;
    expect(items[0]).toMatchObject({ presentation: "presentacion-2-plazas", sku: null });
    await call("POST", `/pedix/inbox/${id}/import`, { links: [{ productId: "producto-colchon", presentation: "presentacion-2-plazas", sku: "COL-140" }] });
    // Dos colchones a 220.000 y una sola funda de 15.000: la cantidad de la opción ya es la total.
    expect((await pedidos())[0].items[0]).toMatchObject({ sku: "COL-140", quantity: 2, price: 227500, details: "Funda impermeable" });
    expect((await pedidos())[0].total).toBe(241100);
  });

  it("el pago se confirma con un update, y MERCADOPAGO solo no es pagado", async () => {
    await evento("create", { paymentMethod: "MERCADOPAGO", paymentStatus: "UNPAID" });
    expect((await pedidos())[0].externalPaid).toBe(0);
    await evento("update", { paymentStatus: "PARTIAL", paidAmount: 100000 });
    expect((await pedidos())[0]).toMatchObject({ externalPaymentStatus: "PARTIAL", externalPaid: 100000 });
    expect(await evento("update", { paymentStatus: "PAID", paidAmount: 241100 })).toMatchObject({ result: "updated", gestor: { status: "existing" } });
    expect((await pedidos())[0]).toMatchObject({ externalPaymentStatus: "PAID", externalPaid: 241100, total: 241100 });
    await evento("update", { paymentStatus: "REFUNDED" });
    expect((await pedidos())[0].externalPaid).toBe(0);
    expect(await pedidos()).toHaveLength(1);
  });

  it("un create que llega después del update no pisa el pago, aunque se haya reenviado más tarde", async () => {
    expect((await evento("update", { paymentStatus: "PAID" })).gestor.status).toBe("imported");
    expect((await evento("create")).result).toBe("outdated");
    expect((await pedidos())[0].externalPaid).toBe(241100);
  });

  it("cancelar o borrar en Pedix cancela el pedido si no salió", async () => {
    await evento("create");
    const r = await evento("update", { status: "canceled" });
    expect(r).toMatchObject({ gestor: { status: "cancelled", number: "#0001", shipped: false } });
    expect((await pedidos())[0]).toMatchObject({ status: "cancelled", externalCancelledAt: expect.any(String) });
    expect((await call("GET", "/products")).body.find((p: { sku: string }) => p.sku === "COL-2P").stock.every((s: { reserved: number }) => s.reserved === 0)).toBe(true);

    // Borrado: solo viene el pedido anterior. Y uno que nunca entró no se crea.
    await evento("create", { id: 2 }, { documentId: "doc-2" });
    expect((await evento("delete", null, { documentId: "doc-2" })).gestor).toMatchObject({ status: "cancelled", number: "#0002" });
    expect((await evento("update", { id: 3, status: "canceled" }, { documentId: "doc-3" })).gestor).toMatchObject({ status: "cancelled", number: null });
    expect(await pedidos()).toHaveLength(2);
    expect(await bandeja()).toMatchObject({ orders: [], unreadable: [] });
  });

  it("si la mercadería ya salió, avisa y no lo cancela", async () => {
    await evento("create");
    const items = ["COL-2P", "FUN-IMP", "ALM-01"].map((sku) => ({ sku, quantity: 5 }));
    await call("POST", "/documents", { requestId: crypto.randomUUID(), type: "entry", toStoreId: "centro", items });
    expect((await call("POST", "/orders/1/status", { status: "dispatched" })).status).toBe(200);
    expect((await evento("update", { status: "canceled" })).gestor).toMatchObject({ status: "cancelled", shipped: true });
    expect((await pedidos())[0]).toMatchObject({ status: "dispatched", externalCancelledAt: expect.any(String) });
  });

  it("un cambio en un pedido viejo que nunca se recibió no lo crea; en uno de esta semana, sí", async () => {
    expect((await evento("update", { created: "2026-12-01T10:00:00.000Z" })).gestor.status).toBe("dismissed");
    expect((await evento("update", { id: 5, created: "2026-12-26T10:00:00.000Z" }, { documentId: "doc-5" })).gestor.status).toBe("imported");
  });

  it("un medio de pago desconocido entra como otro, con su nombre", async () => {
    await evento("create", { paymentMethod: "Cuenta corriente", finalAmount: 260000 });
    expect((await pedidos())[0]).toMatchObject({ paymentMethod: "other", externalPaymentMethod: "Cuenta corriente", total: 260000 });
    // Total mayor que lo esperado: son los recargos, que Pedix no manda aparte.
    expect((await pedidos())[0].notes).toBe("En Pedix: cupón HOGAR10 -$25.900, recargos $18.900.");
  });

  it("probar con el mensaje de un borrado real no toca al pedido verdadero", async () => {
    await evento("create");
    const borrado = armarPush({ eventType: "delete", documentId: "Fh3kPq9", afterData: null, beforeData: { ...ejemploDePedix, establishmentId: cuenta } });
    expect((await call("POST", "/pedix/simulate", borrado)).body.gestor).toMatchObject({ status: "cancelled", number: null });
    expect((await pedidos())[0].status).toBe("pending");
  });
});

it("los campos personalizados se leen con cualquier forma", () => {
  expect(customFieldLines([{ name: "Talle", value: { id: 1, name: "M" } }, { question: "Colores", answer: ["Rojo", "Azul"] }])).toEqual(["Talle: M", "Colores: Rojo, Azul"]);
  expect(customFieldLines({ dni: 30111222, regalo: false, vacio: null })).toEqual(["dni: 30111222", "regalo: No"]);
  expect(customFieldLines([{ codigo: "A1", nota: "frágil" }, "suelto", null, []])).toEqual(["codigo: A1, nota: frágil", "suelto"]);
  expect(customFieldLines("Dejar en portería")).toEqual(["Dejar en portería"]);
  for (const nada of [undefined, null, "", [], {}]) expect(customFieldLines(nada)).toEqual([]);
});

it("la presentación se identifica por id, nombre o contenido", () => {
  expect([null, undefined, "", {}, "160", { id: 7, name: "x" }, { name: "x" }, { medida: 1 }, { items: [{ id: "a" }, { id: "b" }] }].map(presentationKey)).toEqual(["", "", "", "", "160", "7", "x", '{"medida":1}', "a+b"]);
});
