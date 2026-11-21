// Cambios hechos desde el gestor sobre los pedidos (cualquier campo, observación, estado y remitos),
// simulados en memoria hasta que exista el backend. Se aplican sobre lo que lee la API, así toda la app
// (Hoy, Pedidos, contadores, la ficha) ve lo mismo.
//
// PENDIENTE (backend): los pedidos se guardan en nuestra base; lo editado acá se persiste ahí y se le avisa
// al vendedor. Cancelar o cambiar el estado en Pedix depende de que su API lo permita (hoy solo lee).
import { useMemo, useSyncExternalStore } from "react"
import { getOrders, useData } from "@/api"
import type { Order, OrderStatus } from "@/api/types"

/** Lo que se puede cambiar de un pedido. */
export type OrderPatch = Partial<Omit<Order, "number" | "sellerId" | "createdAt">>

export interface Remito {
  /** "0001-00000001": punto de venta y número correlativo. */
  number: string
  issuedAt: Date
}

interface Edits {
  patches: Record<string, OrderPatch>
  remitos: Record<string, Remito>
}

let edits: Edits = { patches: {}, remitos: {} }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
const useEdits = () => useSyncExternalStore(subscribe, () => edits)

/** Aplica un cambio sobre un pedido (se suma a los anteriores). */
export function updateOrder(number: string, patch: OrderPatch) {
  edits = { ...edits, patches: { ...edits.patches, [number]: { ...edits.patches[number], ...patch } } }
  emit()
}

/** Deja el pedido como estaba antes de un cambio (para "Deshacer"). */
export function restoreOrderPatch(number: string, previous: OrderPatch | undefined) {
  const patches = { ...edits.patches }
  if (previous) patches[number] = previous
  else delete patches[number]
  edits = { ...edits, patches }
  emit()
}

export const getOrderPatch = (number: string) => edits.patches[number]

/** Guarda la observación de un pedido; vacía la borra. */
export const setOrderNote = (number: string, note: string) => updateOrder(number, { notes: note.trim() })
export const setOrderStatus = (number: string, status: OrderStatus) => updateOrder(number, { status })

/** Emite el remito de un pedido (o devuelve el que ya tiene: un pedido lleva un solo remito). */
export function issueRemito(number: string): Remito {
  const existing = edits.remitos[number]
  if (existing) return existing
  const next = Object.keys(edits.remitos).length + 1
  const remito = { number: `0001-${String(next).padStart(8, "0")}`, issuedAt: new Date() }
  edits = { ...edits, remitos: { ...edits.remitos, [number]: remito } }
  emit()
  return remito
}

export function useRemito(number: string | undefined): Remito | undefined {
  const current = useEdits()
  return number ? current.remitos[number] : undefined
}

/** El pedido fue modificado desde el gestor (además de la observación). */
export function useIsEdited(number: string | undefined) {
  const current = useEdits()
  const patch = number ? current.patches[number] : undefined
  return !!patch && Object.keys(patch).some(k => k !== "notes" && k !== "status")
}

/** Pedidos de la API con los cambios hechos acá encima. Reemplaza a `useData(getOrders)`. */
export function useOrders(): Order[] {
  const raw = useData(getOrders)
  const current = useEdits()
  return useMemo(
    () =>
      raw.map(order => {
        const patch = current.patches[order.number]
        if (!patch) return order
        const merged = { ...order, ...patch }
        // Si cambiaron los productos, el total sale de ellos.
        if (patch.items) merged.total = patch.items.reduce((n, i) => n + i.price * i.quantity, 0)
        return merged
      }),
    [raw, current],
  )
}
