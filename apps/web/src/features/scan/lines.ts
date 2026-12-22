// Cuentas de las listas que se arman escaneando. Sin React, para probarlas solas.
import type { DocumentType } from "@/api/types"
import { lineKey } from "../orders/order-rules.ts"

export interface Line {
  sku: string
  /** De qué variante es, si el artículo tiene. */
  variantId?: number | null
  quantity: number
}

/** Suma una unidad. Lo nuevo va arriba; lo que ya estaba no se mueve, así no se corre bajo el dedo. */
export const addUnit = (lines: Line[], item: Omit<Line, "quantity">): Line[] =>
  lines.some(l => lineKey(l) === lineKey(item))
    ? lines.map(l => (lineKey(l) === lineKey(item) ? { ...l, quantity: l.quantity + 1 } : l))
    : [{ ...item, quantity: 1 }, ...lines]

/**
 * Lo que la lista tiene y el documento guardado no: lo leído mientras se guardaba, o después de un intento que
 * llegó al servidor aunque acá se cortó la señal. En un conteo vale el total contado.
 */
export const unsaved = (type: DocumentType, lines: Line[], saved: Line[]): Line[] =>
  lines.flatMap(line => {
    const same = saved.find(s => lineKey(s) === lineKey(line))
    const done = same?.quantity ?? 0
    if (type === "count") return same?.quantity === line.quantity ? [] : [line]
    return line.quantity > done ? [{ ...line, quantity: line.quantity - done }] : []
  })

/** Unidades tildadas de cada SKU: el código no dice de qué variante es. */
export type Picked = Record<string, number>

/** Unidades que faltan tildar. */
export const pending = (items: { sku: string; quantity: number }[], picked: Picked) =>
  items.reduce((sum, i) => sum + Math.max(0, i.quantity - (picked[i.sku] ?? 0)), 0)
