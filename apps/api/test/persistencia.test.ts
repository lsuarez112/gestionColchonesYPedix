import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearApp } from "../src/app.ts";
import type { Db } from "../src/db/client.ts";
import { orderItems, orders, pedixEvents } from "../src/db/schema.ts";
import { aFecha, crearRepositorioPedidos, reprocesarFallidos } from "../src/modules/pedix/orders.repository.ts";
import { sinVerificacion } from "../src/modules/pedix/verifyPubSubJwt.ts";
import { crearDbDePrueba } from "./db.ts";
import { armarPush, pedidoDeEjemplo } from "./ejemplos.ts";

let db: Db;
let cerrar: () => Promise<void>;
let enviar: (push: unknown, authorization?: string) => Promise<number>;
/** Cuerpo de la última respuesta. */
let respuesta: Record<string, unknown>;

async function montar(verificar = sinVerificacion) {
  const app = await crearApp({ verificar, destino: crearRepositorioPedidos(db) });
  enviar = async (push, authorization) => {
    const r = await app.inject({
      method: "POST",
      url: "/webhooks/pedix",
      payload: push as object,
      headers: authorization ? { authorization } : {},
    });
    respuesta = r.json();
    return r.statusCode;
  };
}

const contar = async () => ({
  eventos: (await db.select().from(pedixEvents)).length,
  pedidos: (await db.select().from(orders)).length,
  items: (await db.select().from(orderItems)).length,
});

beforeEach(async () => {
  ({ db, cerrar } = await crearDbDePrueba());
  await montar();
});
afterEach(() => cerrar());

describe("persistencia idempotente", () => {
  it("guarda el pedido, sus items y el payload crudo", async () => {
    const push = armarPush({ messageId: "m-1" });
    expect(await enviar(push)).toBe(200);
    expect(respuesta).toMatchObject({ result: "created", messageId: "m-1", pedixOrderId: "1043" });

    const [evento] = await db.select().from(pedixEvents);
    expect(evento).toMatchObject({ messageId: "m-1", status: "processed", error: null, documentId: "1043" });
    expect(evento!.payload).toEqual(push);

    const [pedido] = await db.select().from(orders);
    expect(pedido).toMatchObject({
      establishmentId: pedidoDeEjemplo.establishmentId,
      pedixOrderId: "1043",
      totalAmount: 531900,
      finalAmount: 539900,
      deliveryCost: 8000,
      couponDiscount: 0,
      paymentMethod: "MERCADOPAGO",
      isDelivery: true,
      customerName: "Cliente De Prueba",
    });
    expect(pedido!.createdAtPedix?.toISOString()).toBe(pedidoDeEjemplo.created);
    expect(pedido!.raw).toEqual(pedidoDeEjemplo);

    const items = await db.select().from(orderItems).orderBy(orderItems.position);
    expect(items.map((i) => [i.productId, i.price, i.qty])).toEqual([
      ["COL-140", 489900, 1],
      ["PRO-IMP", 42000, 1],
    ]);
    expect(items[0]!.selectedOptions).toEqual(pedidoDeEjemplo.cartItems[0]!.selectedOptions);
  });

  it("el mismo mensaje entregado 3 veces deja 1 evento y 1 pedido", async () => {
    const push = armarPush({ messageId: "m-1" });
    for (let i = 0; i < 3; i++) expect(await enviar(push)).toBe(200);
    expect(respuesta.result).toBe("duplicate");
    expect(await contar()).toEqual({ eventos: 1, pedidos: 1, items: 2 });
  });

  it("entregas simultáneas del mismo mensaje tampoco duplican", async () => {
    const push = armarPush({ messageId: "m-1" });
    const codigos = await Promise.all([enviar(push), enviar(push), enviar(push)]);
    expect(codigos).toEqual([200, 200, 200]);
    expect(await contar()).toEqual({ eventos: 1, pedidos: 1, items: 2 });
  });

  it("el mismo pedido en otro mensaje más nuevo actualiza la fila y reemplaza los items", async () => {
    const primero = armarPush({ messageId: "m-1" });
    primero.message.publishTime = "2026-11-18T15:00:00.000Z";
    const segundo = armarPush({
      messageId: "m-2",
      afterData: { ...pedidoDeEjemplo, finalAmount: 500000, cartItems: [pedidoDeEjemplo.cartItems[0]] },
    });
    segundo.message.publishTime = "2026-11-18T15:05:00.000Z";

    await enviar(primero);
    await enviar(segundo);
    expect(respuesta.result).toBe("updated");

    expect(await contar()).toEqual({ eventos: 2, pedidos: 1, items: 1 });
    expect((await db.select().from(orders))[0]!.finalAmount).toBe(500000);
  });

  it("un mensaje más viejo que llega tarde no pisa los datos nuevos", async () => {
    const nuevo = armarPush({ messageId: "m-2", afterData: { ...pedidoDeEjemplo, finalAmount: 500000 } });
    nuevo.message.publishTime = "2026-11-18T15:05:00.000Z";
    const viejo = armarPush({ messageId: "m-1" });
    viejo.message.publishTime = "2026-11-18T15:00:00.000Z";

    await enviar(nuevo);
    expect(await enviar(viejo)).toBe(200);
    expect(respuesta.result).toBe("outdated");

    expect(await contar()).toEqual({ eventos: 2, pedidos: 1, items: 2 });
    expect((await db.select().from(orders))[0]!.finalAmount).toBe(500000);
  });

  it("el mismo número de pedido en otra tienda es otro pedido", async () => {
    await enviar(armarPush({ messageId: "m-1" }));
    await enviar(armarPush({ messageId: "m-2", afterData: { ...pedidoDeEjemplo, establishmentId: "otra-tienda" } }));
    expect((await contar()).pedidos).toBe(2);
  });

  it("si el pedido no se puede leer, guarda el crudo como failed y no crea pedido", async () => {
    const push = armarPush({ messageId: "m-malo", afterData: { sinId: true } });
    expect(await enviar(push)).toBe(200);
    expect(respuesta).toMatchObject({ result: "failed", pedixOrderId: null });
    expect(respuesta.error).toContain("afterData.id");

    const [evento] = await db.select().from(pedixEvents);
    expect(evento!.status).toBe("failed");
    expect(evento!.error).toContain("afterData.id");
    expect(evento!.payload).toEqual(push);
    expect((await contar()).pedidos).toBe(0);
  });

  it("una diferencia de tipo o un null no deja afuera el pedido", async () => {
    const { attributes: _, ...message } = armarPush({
      afterData: {
        ...pedidoDeEjemplo,
        establishmentId: 77,
        coupon: null,
        personalInformation: { name: "Ana\u0000", phone: 3510000000, address: null },
        cartItems: [
          { id: 1, productId: "COL-140", productName: null, price: "42000", qty: "2", selectedOptions: [{ option: null, items: null }] },
          { productId: "PRO-IMP", price: "42.000,50", qty: 1 },
        ],
      },
    }).message;
    expect(await enviar({ message: { ...message, attributes: null } })).toBe(200);
    expect(respuesta).toMatchObject({ result: "created", gestor: { status: "unresolved" } });
    // Un precio ambiguo no se adivina: lo resuelve una persona.
    expect(JSON.stringify(respuesta)).toContain("trae una cantidad o un precio que no se puede usar");
    expect((await db.select().from(orders))[0]).toMatchObject({ establishmentId: "77", customerName: "Ana", customerPhone: "3510000000" });
    expect((await db.select().from(orderItems).orderBy(orderItems.position)).map((i) => [i.price, i.qty])).toEqual([
      [42000, 2],
      [null, 1],
    ]);
  });

  it("un pedido que quedó ilegible con una versión anterior se recupera al arrancar", async () => {
    const push = armarPush({ messageId: "m-viejo" });
    await db.insert(pedixEvents).values({ messageId: "m-viejo", payload: push, status: "failed", error: "versión anterior" });
    expect(await reprocesarFallidos(db)).toBe(1);
    expect(await contar()).toEqual({ eventos: 1, pedidos: 1, items: 2 });
    expect((await db.select().from(pedixEvents))[0]).toMatchObject({ status: "processed", error: null });
    expect(await reprocesarFallidos(db)).toBe(0);
  });

  it("un pedido sin establishmentId queda como failed", async () => {
    const { establishmentId: _, ...sinTienda } = pedidoDeEjemplo;
    const push = armarPush({ afterData: sinTienda });
    push.message.attributes.establishmentId = "";
    delete (push.message.attributes as Record<string, string>).establishmentId;
    await enviar(push);

    const [evento] = await db.select().from(pedixEvents);
    expect(evento).toMatchObject({ status: "failed", error: "evento sin establishmentId" });
    expect((await contar()).pedidos).toBe(0);
  });

  it("un push con JWT inválido no toca la base", async () => {
    await montar(async () => ({ ok: false, motivo: "prueba" }));
    expect(await enviar(armarPush())).toBe(401);
    expect(await contar()).toEqual({ eventos: 0, pedidos: 0, items: 0 });
  });
});

describe("aFecha", () => {
  it("acepta ISO, milisegundos y timestamp de Firestore", () => {
    const iso = "2026-11-18T15:04:05.000Z";
    const ms = Date.parse(iso);
    expect(aFecha(iso)?.toISOString()).toBe(iso);
    expect(aFecha(ms)?.toISOString()).toBe(iso);
    expect(aFecha({ _seconds: ms / 1000, _nanoseconds: 0 })?.toISOString()).toBe(iso);
    expect(aFecha({ seconds: ms / 1000 })?.toISOString()).toBe(iso);
  });

  it("devuelve null para lo que no reconoce", () => {
    expect(aFecha("no es fecha")).toBeNull();
    expect(aFecha(undefined)).toBeNull();
    expect(aFecha({})).toBeNull();
  });
});
