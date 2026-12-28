import { datosEvento, type EventoPedix, type SobrePubSub } from "./types.ts";

const BASE64 = /^[A-Za-z0-9+/_-]*={0,2}$/;

/** Postgres no guarda el carácter nulo ni medio emoji: sin esto, un nombre así haría fallar el pedido en cada reintento. */
function limpiar(valor: unknown): unknown {
  if (typeof valor === "string") return valor.replaceAll("\0", "").toWellFormed();
  if (Array.isArray(valor)) return valor.map(limpiar);
  if (valor && typeof valor === "object") return Object.fromEntries(Object.entries(valor).map(([k, v]) => [limpiar(k), limpiar(v)]));
  return valor;
}

/**
 * Convierte el sobre de Pub/Sub en un evento listo para guardar. Nunca lanza: si `data` no es
 * base64, no es JSON o no tiene la forma esperada, el evento sale igual con el crudo y el motivo,
 * para poder reprocesarlo cuando se corrija el esquema.
 */
export function decodificarMensaje(sobre: SobrePubSub, crudo: unknown): EventoPedix {
  const { message } = limpiar(sobre) as SobrePubSub;
  const atributos = message.attributes;
  const evento: EventoPedix = {
    messageId: message.messageId,
    eventType: atributos.eventType ?? null,
    establishmentId: atributos.establishmentId || null,
    documentId: atributos.documentId || null,
    cancelado: atributos.eventType === "delete",
    crudo: limpiar(crudo),
    datos: null,
    pedido: null,
    pedidoCrudo: null,
    errorDeLectura: null,
  };

  const data = message.data.trim();
  if (!data) {
    evento.errorDeLectura = "el mensaje no trae message.data";
    return evento;
  }
  if (!BASE64.test(data)) {
    evento.errorDeLectura = "message.data no es base64";
    return evento;
  }

  try {
    evento.datos = limpiar(JSON.parse(Buffer.from(data, "base64").toString("utf8")));
  } catch {
    evento.errorDeLectura = "message.data no contiene JSON";
    return evento;
  }

  // Al borrarse no hay pedido actual: se lee el que había.
  const datos = evento.datos as { afterData?: unknown; beforeData?: unknown } | null;
  evento.pedidoCrudo = datos?.afterData ?? (evento.cancelado ? datos?.beforeData : null) ?? null;
  const r = datosEvento.safeParse(evento.pedidoCrudo === null ? datos : { ...datos, afterData: evento.pedidoCrudo });
  if (!r.success) {
    // Solo rutas y códigos: los valores pueden traer datos personales del cliente.
    evento.errorDeLectura = r.error.issues
      .map((i) => `${i.path.join(".") || "(raíz)"}: ${i.code}`)
      .join("; ");
    return evento;
  }

  evento.pedido = r.data.afterData;
  if (/^cancell?ed$/i.test(r.data.afterData.status ?? "")) evento.cancelado = true;
  evento.establishmentId ??= r.data.afterData.establishmentId;
  evento.documentId ??= String(r.data.afterData.id);
  return evento;
}
