import { DrizzleQueryError } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

/** Error con respuesta definida en docs/api-contract.md. `message` se le muestra al usuario. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFound = (what: string) => new ApiError(404, "not_found", `No existe ${what}.`);
export const invalid = (message: string) => new ApiError(400, "invalid_data", message);

/** Única traducción de errores a respuestas de la API. */
export function handleError(error: unknown, req: FastifyRequest, reply: FastifyReply) {
  const e = toApiError(error);
  if (e.status === 500) {
    // El mensaje de Drizzle trae los parámetros de la consulta (hashes, datos personales): se loguea solo la causa.
    const { name, message, stack, code } = (error instanceof DrizzleQueryError ? error.cause : error) as Error & {
      code?: string;
    };
    req.log.error({ err: { type: name, message, stack, code } }, "error no previsto");
  }
  // Un servicio externo falló: al usuario le llega el mensaje, y el detalle queda en el log.
  if (e.cause) req.log.warn({ cause: e.cause }, e.code);
  return reply.code(e.status).send({ error: e.code, message: e.message });
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof z.ZodError) {
    const issue = error.issues[0]!;
    const field = issue.path.join(".");
    return invalid(issue.code === "custom" ? issue.message : `Revisá los datos${field && ` (${field})`}: ${issue.message}`);
  }
  if (error instanceof DrizzleQueryError) {
    const code = (error.cause as { code?: string } | undefined)?.code ?? "";
    if (code === "23505") return new ApiError(409, "already_exists", "Ya existe otro con ese nombre o código.");
    if (code === "23503") return invalid("Alguno de los datos elegidos ya no existe.");
    if (code.startsWith("22")) return invalid("Hay un valor que no se puede guardar.");
  }
  // Cuerpo que no es JSON, demasiado grande, etc.
  const status = (error as { statusCode?: number }).statusCode ?? 500;
  if (status >= 400 && status < 500) return invalid("No se pudo leer lo que se envió.");
  return new ApiError(500, "internal", "No se pudo completar. Probá de nuevo en un momento.");
}

const spanish = { error: z.locales.es().localeError };
export const parse = <T extends z.ZodType>(schema: T, data: unknown): z.output<T> => schema.parse(data, spanish);

/** Un POST sin cuerpo puede traer igual `Content-Type: application/json`. */
export function acceptEmptyJson(app: FastifyInstance) {
  const json = app.getDefaultJsonParser("error", "error");
  app.addContentTypeParser<string>("application/json", { parseAs: "string" }, (req, body, done) =>
    body === "" ? done(null) : json(req, body, done),
  );
}

// --- Piezas de los esquemas ---

export const name = z.string().trim().min(1).max(120);
/** Texto que puede faltar o borrarse: vacío se guarda como null. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish();
export const slugId = z.string().min(1).max(80);
export const sku = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9._-]{1,40}$/, "código de artículo inválido");
export const price = z.number().min(0).max(1_000_000_000);
export const afterQuery = z.object({ after: z.coerce.number().int().min(0).optional() });
export const idParam = z.object({ id: z.coerce.number().int().positive() });

/** Renglones de un pedido o documento. `minQuantity` es 0 en los conteos. En un pedido, cada variante va aparte. */
/** `repeat`: el mismo artículo puede ir en varios renglones (en un pedido, uno bonificado y otro no). */
export const lines = <T extends z.ZodRawShape>(extra: T, minQuantity = 1, repeat = false) =>
  z
    .array(z.object({ sku, quantity: z.number().int().min(minQuantity).max(100_000), ...extra }))
    .min(1)
    .max(200)
    .refine((all) => {
      if (repeat) return true;
      const keys = all.map((line) => {
        const { sku, variantId } = line as { sku: string; variantId?: number | null };
        return `${sku} ${variantId ?? ""}`;
      });
      return new Set(keys).size === keys.length;
    }, "Cada artículo (o variante) puede estar una sola vez.");

export function slugify(text: string): string {
  const slug = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  if (!slug) throw invalid("El nombre necesita al menos una letra o un número.");
  return slug;
}

/** 7 → "0007" */
export const padNumber = (n: number) => String(n).padStart(4, "0");
export const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
