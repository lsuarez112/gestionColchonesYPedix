import { createHash, timingSafeEqual } from "node:crypto";
import { OAuth2Client } from "google-auth-library";

export type ResultadoJwt = { ok: true } | { ok: false; motivo: string };

/** Valida el encabezado Authorization de un push. Se inyecta para poder probar la ruta sin Google. */
export type VerificadorJwt = (authorization: string | undefined) => Promise<ResultadoJwt>;

type Opciones = {
  audience: string;
  serviceAccountEmail: string;
  /** Solo para tests. */
  cliente?: Pick<OAuth2Client, "verifyIdToken">;
};

/**
 * Pub/Sub firma cada push con un JWT de Google. Se acepta solo si la firma y el audience son
 * válidos, el email está verificado y es el de la service account de Pedix.
 */
export function crearVerificadorPubSub({ audience, serviceAccountEmail, cliente }: Opciones): VerificadorJwt {
  const oauth = cliente ?? new OAuth2Client();

  return async (authorization) => {
    const token = /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1];
    if (!token) return { ok: false, motivo: "falta el token Bearer" };

    let claims;
    try {
      const ticket = await oauth.verifyIdToken({ idToken: token, audience });
      claims = ticket.getPayload();
    } catch {
      return { ok: false, motivo: "token inválido, vencido o con otro audience" };
    }

    if (!claims) return { ok: false, motivo: "token sin claims" };
    if (claims.email_verified !== true) return { ok: false, motivo: "email no verificado" };
    if (claims.email !== serviceAccountEmail) return { ok: false, motivo: "service account no autorizada" };
    return { ok: true };
  };
}

/**
 * Mientras falten el audience o la service account de Pedix no hay forma de validar un push:
 * se rechazan todos. Pub/Sub los reintenta, así que no se pierden si la espera es corta.
 */
export const sinConfigurar: VerificadorJwt = async () => ({
  ok: false,
  motivo: "integración sin configurar: faltan PUBSUB_AUDIENCE o PUBSUB_SERVICE_ACCOUNT_EMAIL",
});

const huella = (s: string) => createHash("sha256").update(s).digest();

/**
 * WEBHOOK_TEST_TOKEN: para mandar pedidos de prueba (Postman) al servidor mientras Pedix no confirma el JWT.
 * Acepta `Bearer <token>` y, si no coincide, sigue con el verificador de siempre. Se apaga borrando la variable.
 */
export function conTokenDePrueba(token: string, siguiente: VerificadorJwt): VerificadorJwt {
  const esperado = huella(`Bearer ${token}`);
  return async (authorization) =>
    authorization && timingSafeEqual(huella(authorization), esperado) ? { ok: true } : siguiente(authorization);
}

/** Solo para desarrollo local (SKIP_JWT_VERIFY). La configuración impide usarlo en producción. */
export const sinVerificacion: VerificadorJwt = async () => ({ ok: true });
