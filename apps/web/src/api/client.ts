// Llamadas a la API (/api, mismo dominio: la sesión viaja en la cookie).

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

// Las fechas llegan en ISO 8601; `deliveryDate` es solo un día (AAAA-MM-DD) y queda como texto.
const reviveDates = (key: string, value: unknown) =>
  key.endsWith("At") && typeof value === "string" ? new Date(value) : value

/** Pide a la API y devuelve la respuesta con las fechas convertidas. Un `Blob` (una foto) viaja tal cual. Los errores traen un `message` para mostrar. */
export async function request<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const file = body instanceof Blob
  let res: Response
  let text: string
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": file ? body.type : "application/json" },
      body: body === undefined || file ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    })
    text = await res.text()
  } catch {
    throw new ApiError(0, "offline", "Sin conexión. Revisá la señal y probá de nuevo.")
  }
  const isJson = res.headers.get("content-type")?.includes("json")
  if (res.ok) return (text && isJson ? JSON.parse(text, reviveDates) : undefined) as T
  // La sesión venció: a Ingresar, y después se vuelve a esta pantalla.
  if (res.status === 401 && !path.startsWith("/auth/")) {
    window.location.assign(`/ingresar?volver=${encodeURIComponent(window.location.pathname + window.location.search)}`)
  }
  const error = (text && isJson ? JSON.parse(text) : {}) as { error?: string; message?: string }
  throw new ApiError(res.status, error.error ?? "unknown", error.message ?? "No se pudo completar. Probá de nuevo en un momento.")
}

/** Identificador para no duplicar altas al reintentar. `crypto.randomUUID` no existe sin HTTPS (celular en la red local). */
export function newRequestId() {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const hex = Array.from(b, n => n.toString(16).padStart(2, "0")).join("")
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")
}
