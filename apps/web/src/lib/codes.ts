// Códigos impresos (docs/api-contract.md): el QR es un enlace a /escanear, así también lo abre la cámara común.
type Coded = { sku: string; barcode: string | null }

export type ScanTarget =
  | { kind: "product"; code: string }
  | { kind: "order"; id: number }
  | { kind: "document"; id: number }

const url = (key: string, value: string | number) => `${window.location.origin}/escanear?${key}=${encodeURIComponent(value)}`
export const productUrl = (sku: string) => url("articulo", sku)
export const orderUrl = (id: number) => url("pedido", id)
export const documentUrl = (id: number) => url("documento", id)

/** Qué es lo que se leyó. Un texto suelto es el código de un artículo (Code 128 con el SKU o el de fábrica). */
export function parseCode(text: string): ScanTarget {
  const raw = text.trim()
  const query = /\/escanear\?(.+)$/.exec(raw)?.[1]
  return (query && targetFromParams(new URLSearchParams(query))) || { kind: "product", code: raw }
}

/** Lo mismo, desde la URL de /escanear. */
export function targetFromParams(params: URLSearchParams): ScanTarget | null {
  const code = params.get("articulo")
  if (code) return { kind: "product", code }
  const order = Number(params.get("pedido"))
  if (Number.isInteger(order) && order > 0) return { kind: "order", id: order }
  const document = Number(params.get("documento"))
  if (Number.isInteger(document) && document > 0) return { kind: "document", id: document }
  return null
}

/** Artículo por SKU o código de fábrica. Un EAN-13 que empieza en 0 puede leerse como UPC-A, sin ese 0. */
export function findProduct<P extends Coded>(products: P[], code: string): P | undefined {
  const c = code.trim().toUpperCase()
  return (
    products.find(p => p.sku === c || p.barcode?.toUpperCase() === c) ??
    products.find(p => p.barcode === `0${c}` || `0${p.barcode}` === c)
  )
}
