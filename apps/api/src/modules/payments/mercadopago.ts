import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ApiError } from "../manager/http.ts";

const API = "https://api.mercadopago.com";

const order = z.object({
  id: z.string(),
  status: z.string(),
  last_updated_date: z.coerce.date().nullish(),
  transactions: z
    .object({
      payments: z
        .array(z.object({ id: z.string(), status: z.string(), payment_method: z.object({ installments: z.number().int().nullish() }).nullish() }))
        .nullish(),
    })
    .nullish(),
});
const newOrder = order.extend({ checkout_url: z.url() });
export type Order = z.output<typeof order>;

/** Cuotas sin interés: ninguna, todas hasta el máximo, o solo el máximo. Mercado Pago no acepta una lista suelta ("3 y 6"). */
export type InterestFree = "none" | "upTo" | "only";
type NewOrder = { reference: string; title: string; total: number; installments: number; interestFree: InterestFree; expiresInDays: number; payerEmail: string };
/** `publicUrl`: dirección https del gestor, a la que vuelve el cliente después de pagar. Sin ella, se queda en Mercado Pago. */
type Options = { accessToken: string; publicUrl?: string; webhookSecret?: string; fetch?: typeof fetch };

export type MercadoPago = ReturnType<typeof createMercadoPago>;
/** `test`: con las credenciales de prueba, no cobra de verdad. */
export type MercadoPagoModes = { live?: MercadoPago; test?: MercadoPago };

/** Lo que se usa de la API de Mercado Pago: Checkout Pro vía Orders API. */
export function createMercadoPago({ accessToken, publicUrl, webhookSecret, fetch: send = fetch }: Options) {
  /** `key`: repetir un POST con la misma clave no repite la operación. */
  async function call(method: "GET" | "POST", path: string, { key, body }: { key?: string; body?: object } = {}): Promise<unknown> {
    let cause: unknown;
    try {
      const res = await send(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(key && { "X-Idempotency-Key": key }),
          ...(body && { "Content-Type": "application/json" }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return await res.json();
      if (res.status === 404 && method === "GET") return null;
      const { errors, message } = (await res.json().catch(() => ({}))) as { errors?: unknown; message?: unknown };
      cause = { status: res.status, errors, message };
    } catch (e) {
      cause = { message: (e as Error).message };
    }
    const failure = new ApiError(502, "mercado_pago", "Mercado Pago no respondió bien. Probá de nuevo en un momento.");
    failure.cause = cause;
    throw failure;
  }

  /** Null si no existe. */
  const getOrder = async (id: string): Promise<Order | null> => order.nullable().parse(await call("GET", `/v1/orders/${encodeURIComponent(id)}`));

  return {
    getOrder,

    async createOrder({ reference, title, total, installments, interestFree, expiresInDays, payerEmail }: NewOrder) {
      const amount = total.toFixed(2);
      const back = publicUrl && new URL(`/pago/${reference}`, publicUrl).href;
      const free = interestFree === "upTo" ? { type: "range", values: [1, installments] } : { type: "list", values: [installments] };
      const created = newOrder.parse(
        await call("POST", "/v1/orders", {
          key: reference,
          body: {
            type: "online",
            processing_mode: "manual",
            external_reference: reference,
            total_amount: amount,
            items: [{ title, quantity: 1, unit_price: amount }],
            payer: { email: payerEmail },
            config: {
              payment_method: {
                max_installments: installments,
                ...(interestFree !== "none" && installments > 1 && { installments: { interest_free: free } }),
              },
              ...(back && { online: { success_url: back, pending_url: back, failure_url: back, auto_return: "approved" } }),
            },
            // Sin esto vence a las 24 horas.
            expiration_time: `P${expiresInDays}D`,
          },
        }),
      );
      return { id: created.id, url: created.checkout_url };
    },

    /** Devuelve cómo quedó: si ya no se podía cancelar (por ejemplo, la pagaron), su estado actual. */
    async cancelOrder(id: string): Promise<Order | null> {
      try {
        return order.parse(await call("POST", `/v1/orders/${encodeURIComponent(id)}/cancel`, { key: randomUUID() }));
      } catch (e) {
        if (((e as Error).cause as { status?: number } | undefined)?.status === 409) return getOrder(id);
        throw e;
      }
    },

    /**
     * Firma de un aviso: HMAC-SHA256 de `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, sin lo que no vino. El SDK
     * oficial firma el id como llega; otras guías de Mercado Pago lo pasan a minúsculas: se aceptan los dos.
     */
    isSigned(dataId: string | undefined, requestId: string | undefined, signature: string | undefined): boolean {
      if (!webhookSecret || !signature) return false;
      const parts = new Map(signature.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
      const ts = parts.get("ts");
      const v1 = parts.get("v1");
      if (!ts || !v1) return false;
      const received = Buffer.from(v1, "hex");
      return [dataId, dataId?.toLowerCase()].some((id) => {
        const manifest = `${id ? `id:${id};` : ""}${requestId ? `request-id:${requestId};` : ""}ts:${ts};`;
        const expected = createHmac("sha256", webhookSecret).update(manifest).digest();
        return received.length === expected.length && timingSafeEqual(received, expected);
      });
    },
  };
}
