import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { crearApp } from "../src/app.ts";
import { cargarConfig } from "../src/config.ts";
import type { EventoPedix } from "../src/modules/pedix/types.ts";
import { conTokenDePrueba, crearVerificadorPubSub, sinConfigurar, sinVerificacion, type VerificadorJwt } from "../src/modules/pedix/verifyPubSubJwt.ts";
import { armarPush, pedidoDeEjemplo } from "./ejemplos.ts";

const AUDIENCE = "https://gestor.example/webhooks/pedix";
const CUENTA = "pedix-push@proyecto.iam.gserviceaccount.com";

/** Verificador real con un cliente de Google simulado: "bueno" devuelve los claims dados, el resto falla. */
function verificadorCon(claims: Record<string, unknown> = { email: CUENTA, email_verified: true }) {
  return crearVerificadorPubSub({
    audience: AUDIENCE,
    serviceAccountEmail: CUENTA,
    cliente: {
      verifyIdToken: async ({ idToken, audience }: { idToken: string; audience?: unknown }) => {
        if (idToken !== "bueno" || audience !== AUDIENCE) throw new Error("firma inválida");
        return { getPayload: () => claims };
      },
    } as never,
  });
}

async function montar(verificar: VerificadorJwt = verificadorCon()) {
  const recibidos: EventoPedix[] = [];
  const app = await crearApp({ verificar, destino: { recibir: async (e) => (recibidos.push(e), { result: "failed", error: "prueba" }) } });
  const enviar = (payload: unknown, authorization?: string) =>
    app.inject({
      method: "POST",
      url: "/webhooks/pedix",
      payload: payload as object,
      headers: authorization ? { authorization } : {},
    });
  return { app, recibidos, enviar };
}

describe("POST /webhooks/pedix: autenticación", () => {
  it("rechaza sin encabezado Authorization y no entrega nada", async () => {
    const { enviar, recibidos } = await montar();
    expect((await enviar(armarPush())).statusCode).toBe(401);
    expect(recibidos).toHaveLength(0);
  });

  it("rechaza un token inválido", async () => {
    const { enviar, recibidos } = await montar();
    expect((await enviar(armarPush(), "Bearer malo")).statusCode).toBe(401);
    // Ni siquiera lee el cuerpo: uno de más de 5 MB también da 401.
    expect((await enviar({ relleno: "x".repeat(6_000_000) }, "Bearer malo")).statusCode).toBe(401);
    expect(recibidos).toHaveLength(0);
  });

  it("rechaza un esquema que no es Bearer", async () => {
    const { enviar } = await montar();
    expect((await enviar(armarPush(), "Basic bueno")).statusCode).toBe(401);
  });

  it("rechaza un token válido de otra service account", async () => {
    const { enviar, recibidos } = await montar(verificadorCon({ email: "otra@proyecto.iam.gserviceaccount.com", email_verified: true }));
    expect((await enviar(armarPush(), "Bearer bueno")).statusCode).toBe(401);
    expect(recibidos).toHaveLength(0);
  });

  it("rechaza si el email no está verificado", async () => {
    const { enviar, recibidos } = await montar(verificadorCon({ email: CUENTA, email_verified: false }));
    expect((await enviar(armarPush(), "Bearer bueno")).statusCode).toBe(401);
    expect(recibidos).toHaveLength(0);
  });
});

describe("POST /webhooks/pedix: sin configurar", () => {
  it("rechaza todo, incluso con token, y no entrega nada", async () => {
    const { enviar, recibidos } = await montar(sinConfigurar);
    expect((await enviar(armarPush(), "Bearer bueno")).statusCode).toBe(401);
    expect(recibidos).toHaveLength(0);
  });
});

describe("POST /webhooks/pedix: token de prueba", () => {
  const TOKEN = "a".repeat(32);

  it("acepta el token de prueba aunque Pedix no esté configurado", async () => {
    const { enviar, recibidos } = await montar(conTokenDePrueba(TOKEN, sinConfigurar));
    expect((await enviar(armarPush(), `Bearer ${TOKEN}`)).statusCode).toBe(200);
    expect(recibidos).toHaveLength(1);
  });

  it("rechaza otro token y sigue aceptando el JWT de Google", async () => {
    const { enviar, recibidos } = await montar(conTokenDePrueba(TOKEN, verificadorCon()));
    expect((await enviar(armarPush(), `Bearer ${TOKEN}x`)).statusCode).toBe(401);
    expect((await enviar(armarPush(), TOKEN)).statusCode).toBe(401);
    expect((await enviar(armarPush(), "Bearer bueno")).statusCode).toBe(200);
    expect(recibidos).toHaveLength(1);
  });

  it("exige un token largo", () => {
    expect(() => cargarConfig({ WEBHOOK_TEST_TOKEN: "corto" })).toThrow(/WEBHOOK_TEST_TOKEN/);
  });
});

describe("POST /webhooks/pedix: contenido", () => {
  it("acepta un pedido válido y lo entrega con sus identificadores", async () => {
    const { enviar, recibidos } = await montar();
    const push = armarPush({ messageId: "m-1" });
    expect((await enviar(push, "Bearer bueno")).statusCode).toBe(200);

    expect(recibidos).toHaveLength(1);
    const evento = recibidos[0]!;
    expect(evento.messageId).toBe("m-1");
    expect(evento.documentId).toBe(String(pedidoDeEjemplo.id));
    expect(evento.establishmentId).toBe(pedidoDeEjemplo.establishmentId);
    expect(evento.pedido?.id).toBe(pedidoDeEjemplo.id);
    expect(evento.pedido?.cartItems).toHaveLength(2);
    expect(evento.errorDeLectura).toBeNull();
    expect(evento.crudo).toEqual(push);
  });

  it("conserva los campos que el esquema no conoce", async () => {
    const { enviar, recibidos } = await montar();
    await enviar(armarPush({ afterData: { ...pedidoDeEjemplo, campoNuevo: "x" } }), "Bearer bueno");
    expect((recibidos[0]!.pedido as Record<string, unknown>).campoNuevo).toBe("x");
  });

  it("responde 400 si el cuerpo no es un push de Pub/Sub", async () => {
    const { enviar, recibidos } = await montar();
    const r = await enviar({ cualquier: "cosa" }, "Bearer bueno");
    expect(r.statusCode).toBe(400);
    expect(r.json().message).toContain("message.data");
    expect(recibidos).toHaveLength(0);
  });

  it("si data no es JSON, entrega igual el crudo con el motivo", async () => {
    const { enviar, recibidos } = await montar();
    const push = armarPush();
    push.message.data = Buffer.from("esto no es json").toString("base64");
    expect((await enviar(push, "Bearer bueno")).statusCode).toBe(200);
    expect(recibidos[0]!.pedido).toBeNull();
    expect(recibidos[0]!.errorDeLectura).toMatch(/JSON/);
    expect(recibidos[0]!.crudo).toEqual(push);
  });

  it("si el pedido no tiene la forma esperada, entrega el crudo sin filtrar valores en el motivo", async () => {
    const { enviar, recibidos } = await montar();
    const push = armarPush({ afterData: { personalInformation: { name: "Dato Personal" } } });
    expect((await enviar(push, "Bearer bueno")).statusCode).toBe(200);
    const evento = recibidos[0]!;
    expect(evento.pedido).toBeNull();
    expect(evento.errorDeLectura).toContain("afterData.id");
    expect(evento.errorDeLectura).not.toContain("Dato Personal");
    expect(evento.datos).not.toBeNull();
  });

  it("responde 500 si el destino falla, para que Pub/Sub reintente", async () => {
    const app = await crearApp({
      verificar: sinVerificacion,
      destino: { recibir: async () => Promise.reject(new Error("base caída")) },
    });
    const r = await app.inject({ method: "POST", url: "/webhooks/pedix", payload: armarPush() });
    expect(r.statusCode).toBe(500);
  });

  it("si falla la base, los datos del cliente no van al log ni a la respuesta", async () => {
    const lineas: string[] = [];
    const app = await crearApp({
      verificar: sinVerificacion,
      destino: {
        recibir: async () => Promise.reject(new DrizzleQueryError("insert", ["Dato Personal"], new Error("base caída"))),
      },
      logger: { stream: { write: (linea: string) => void lineas.push(linea) } },
    });
    const r = await app.inject({ method: "POST", url: "/webhooks/pedix", payload: armarPush() });
    expect(r.statusCode).toBe(500);
    expect(lineas.join()).toContain("base caída");
    expect(lineas.join() + r.body).not.toContain("Dato Personal");
  });
});

describe("GET /health", () => {
  it("responde 200", async () => {
    const { app } = await montar();
    expect((await app.inject({ method: "GET", url: "/health" })).statusCode).toBe(200);
  });
});

describe("configuración", () => {
  const DB = { DATABASE_URL: "postgres://u:p@127.0.0.1:5432/db" };
  const base = { ...DB, PUBSUB_AUDIENCE: AUDIENCE, PUBSUB_SERVICE_ACCOUNT_EMAIL: CUENTA };

  it("no arranca con SKIP_JWT_VERIFY en producción", () => {
    expect(() => cargarConfig({ ...base, NODE_ENV: "production", SKIP_JWT_VERIFY: "true" })).toThrow(/SKIP_JWT_VERIFY/);
  });

  it("arranca sin audience ni service account (el webhook rechaza todo hasta tenerlos)", () => {
    const c = cargarConfig({ ...DB, NODE_ENV: "production", PUBSUB_AUDIENCE: "", PUBSUB_SERVICE_ACCOUNT_EMAIL: "" });
    expect(c.PUBSUB_AUDIENCE).toBeUndefined();
    expect(c.PUBSUB_SERVICE_ACCOUNT_EMAIL).toBeUndefined();
  });

  it("exige DATABASE_URL", () => {
    expect(() => cargarConfig({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
  });

  it("permite omitirlas en desarrollo con SKIP_JWT_VERIFY", () => {
    expect(cargarConfig({ ...DB, NODE_ENV: "development", SKIP_JWT_VERIFY: "true" }).SKIP_JWT_VERIFY).toBe(true);
  });

  it("acepta la configuración completa de producción", () => {
    expect(cargarConfig({ ...base, NODE_ENV: "production" }).SKIP_JWT_VERIFY).toBe(false);
  });
});
