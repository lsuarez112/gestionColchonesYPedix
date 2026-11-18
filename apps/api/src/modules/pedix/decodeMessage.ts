import { datosEvento, type EventoPedix, type SobrePubSub } from "./types.ts";

const BASE64 = /^[A-Za-z0-9+/_-]*={0,2}$/;

/**
 * Convierte el sobre de Pub/Sub en un evento listo para guardar. Nunca lanza: si `data` no es
 * base64, no es JSON o no tiene la forma esperada, el evento sale igual con el crudo y el motivo,
 * para poder reprocesarlo cuando se corrija el esquema.
 */
export function decodificarMensaje(sobre: SobrePubSub, crudo: unknown): EventoPedix {
  const { message } = sobre;
  const atributos = message.attributes;
  const evento: EventoPedix = {
    messageId: message.messageId,
    eventType: atributos.eventType ?? null,
    establishmentId: atributos.establishmentId ?? null,
    documentId: atributos.documentId ?? null,
    crudo,
    datos: null,
    pedido: null,
    errorDeLectura: null,
  };

  const data = message.data.trim();
  if (!BASE64.test(data)) {
    evento.errorDeLectura = "message.data no es base64";
    return evento;
  }

  try {
    evento.datos = JSON.parse(Buffer.from(data, "base64").toString("utf8"));
  } catch {
    evento.errorDeLectura = "message.data no contiene JSON";
    return evento;
  }

  const r = datosEvento.safeParse(evento.datos);
  if (!r.success) {
    // Solo rutas y códigos: los valores pueden traer datos personales del cliente.
    evento.errorDeLectura = r.error.issues
      .map((i) => `${i.path.join(".") || "(raíz)"}: ${i.code}`)
      .join("; ");
    return evento;
  }

  evento.pedido = r.data.afterData;
  evento.establishmentId ??= r.data.afterData.establishmentId ?? null;
  evento.documentId ??= String(r.data.afterData.id);
  return evento;
}
