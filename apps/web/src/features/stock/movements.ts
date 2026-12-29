// Últimos movimientos de un artículo: lo único que su ficha pide aparte. Se adelantan apenas se ve la intención de abrirla.
import { currentVersion, request, type Movement } from "@/api"
import { createDetailCache } from "@/lib/detail-cache"

export const movementsCache = createDetailCache<string, Movement[]>(sku => request("GET", `/movements?sku=${encodeURIComponent(sku)}`), currentVersion)

/** Pasar el mouse por la lista no pide cada fila: solo donde se detiene. */
const HOVER_MS = 60
let hover = 0

/** `now`: se enfocó o se apretó; si no, solo pasó el mouse por encima. */
export function prefetchMovements(sku: string, now: boolean) {
  window.clearTimeout(hover)
  if (now) movementsCache.load(sku)
  else hover = window.setTimeout(() => movementsCache.load(sku), HOVER_MS)
}
