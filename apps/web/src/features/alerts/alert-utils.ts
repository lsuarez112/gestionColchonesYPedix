// Reglas y ayudas de la pantalla Alertas. Solo cálculos, sin JSX.
import type { Alert, AlertField, Catalog, FieldGroup, Seller, Settings } from "@/api/types"
import { activeFields, isSilenced, unresolvedFields } from "@/lib/metrics"
import copy from "./copy.json"

export const ALL = "all"
export type View = "seller" | "product"
export type Status = "open" | "silenced"
export const TYPE_GROUPS: FieldGroup[] = [1, 2, 3]

/** Identifica un producto de un vendedor. */
export const alertKey = (a: Pick<Alert, "sellerId" | "sku">) => `${a.sellerId}|${a.sku}`
/** Identifica un campo dentro de una alerta. */
export const fieldKey = (a: Pick<Alert, "sellerId" | "sku">, f: Pick<AlertField, "field">) => `${alertKey(a)}|${f.field}`

/** Lo que se decidió en pantalla sobre un campo (simulado hasta que exista el backend). */
export interface FieldOverride { ignored?: boolean; snoozedDays?: number }

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match))

export const addDays = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d
}

/** Grupo (1 = precio y stock …) de cada campo, según el catálogo. */
export const groupOfField = (catalog: Catalog) => {
  const map = new Map(catalog.fields.map(f => [f.id, f.group]))
  return (f: AlertField): FieldGroup => map.get(f.field) ?? 3
}
export const labelOfField = (catalog: Catalog) => {
  const map = new Map(catalog.fields.map(f => [f.id, f.label]))
  return (f: AlertField) => map.get(f.field) ?? f.field
}

/** Campos que se muestran según el estado y el tipo elegidos, de lo más grave a lo menos. */
export function visibleFields(a: Alert, settings: Settings, catalog: Catalog, status: Status, type: string) {
  const group = groupOfField(catalog)
  return activeFields(a, settings)
    .filter(f => (status === "open") === !isSilenced(f) && (type === ALL || group(f) === Number(type)))
    .sort((x, y) => group(x) - group(y))
}

export interface DiffPart { kind: "same" | "del" | "ins"; text: string }

/** Diferencia palabra por palabra entre dos textos largos: lo que falta va tachado y lo agregado, resaltado. */
export function diffWords(master: string, other: string): DiffPart[] | null {
  const a = master.split(/\s+/), b = other.split(/\s+/), n = a.length, m = b.length
  const t = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  if (t[0][0] < 2) return null // casi nada en común: no vale la pena marcarlo
  const parts: { kind: DiffPart["kind"]; words: string[] }[] = []
  const push = (kind: DiffPart["kind"], word: string) => {
    const last = parts.at(-1)
    if (last && last.kind === kind) last.words.push(word)
    else parts.push({ kind, words: [word] })
  }
  let i = 0, j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { push("same", a[i]); i++; j++ }
    else if (i < n && (j >= m || t[i + 1][j] >= t[i][j + 1])) push("del", a[i++])
    else push("ins", b[j++])
  }
  return parts.map(p => ({ kind: p.kind, text: p.words.join(" ") }))
}

/** Enlace al producto en el admin del vendedor. PENDIENTE: confirmar con Pedix la ruta real (como en el mockup). */
export const productUrl = (seller: Seller, sku: string) => `${seller.adminUrl}/productos?buscar=${encodeURIComponent(sku)}`

/** Un mensaje por vendedor, armado con la plantilla de Configuración. */
export interface NoticeItem { seller: Seller; alerts: Alert[]; text: string }

export function buildNotice(settings: Settings, catalog: Catalog, seller: Seller, alerts: Alert[]): NoticeItem {
  const label = labelOfField(catalog)
  const differences = alerts
    .map(a =>
      [
        fill(copy.notice.line, { product: a.productName, sku: a.sku }),
        ...unresolvedFields(a, settings).map(f => fill(copy.notice.diffLine, { field: label(f), master: f.master, seller: f.seller })),
      ].join("\n"),
    )
    .join("\n\n")
  const values: Record<string, string> = { contact: seller.contactName.split(" ")[0], seller: seller.name, differences }
  return { seller, alerts, text: settings.alertTemplate.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m) }
}
