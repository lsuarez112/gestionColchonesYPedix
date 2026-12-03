// Cuentas de las listas que se arman escaneando. Sin React, para probarlas solas.
import type { DocumentType } from "@/api/types"

export interface Line {
  sku: string
  quantity: number
}

/** Suma una unidad. Lo nuevo va arriba; lo que ya estaba no se mueve, así no se corre bajo el dedo. */
export const addUnit = (lines: Line[], sku: string): Line[] =>
  lines.some(l => l.sku === sku)
    ? lines.map(l => (l.sku === sku ? { ...l, quantity: l.quantity + 1 } : l))
    : [{ sku, quantity: 1 }, ...lines]

/**
 * Lo que la lista tiene y el documento guardado no: lo leído mientras se guardaba, o después de un intento que
 * llegó al servidor aunque acá se cortó la señal. En un conteo vale el total contado.
 */
export const unsaved = (type: DocumentType, lines: Line[], saved: Line[]): Line[] =>
  lines.flatMap(line => {
    const done = saved.find(s => s.sku === line.sku)?.quantity ?? 0
    if (type === "count") return saved.some(s => s.sku === line.sku && s.quantity === line.quantity) ? [] : [line]
    return line.quantity > done ? [{ ...line, quantity: line.quantity - done }] : []
  })

export type Picked = Record<string, number>

/** Unidades que faltan tildar. */
export const pending = (items: Line[], picked: Picked) =>
  items.reduce((sum, i) => sum + Math.max(0, i.quantity - (picked[i.sku] ?? 0)), 0)
