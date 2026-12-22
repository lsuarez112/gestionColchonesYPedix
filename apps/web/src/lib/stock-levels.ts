// Cuentas de stock, sin dependencias. Cada variante tiene el suyo y el del artículo es la suma.
import type { Product, StoreStock } from "@/api/types"

const sum = (rows: StoreStock[], storeId: string | null) =>
  rows
    .filter(s => !storeId || s.storeId === storeId)
    .reduce((a, s) => ({ onHand: a.onHand + s.onHand, reserved: a.reserved + s.reserved }), { onHand: 0, reserved: 0 })

/**
 * Físico, reservado y disponible en una tienda, o en todas con null. Sin `variantId`, el total del artículo; con un id,
 * el de esa variante; con null, lo que no es de ninguna (todo, si el artículo no tiene variantes).
 */
export function stockOf(product: Product, storeId: string | null, variantId?: number | null) {
  const rows = variantId == null ? product.stock : (product.variants.find(v => v.id === variantId)?.stock ?? [])
  const { onHand, reserved } = sum(rows, storeId)
  const split = variantId === null ? sum(product.variants.flatMap(v => v.stock), storeId) : { onHand: 0, reserved: 0 }
  const own = { onHand: onHand - split.onHand, reserved: reserved - split.reserved }
  return { ...own, available: own.onHand - own.reserved }
}

export interface VariantChoice {
  /** null: el artículo solo, o lo que no se repartió entre sus variantes. */
  id: number | null
  /** Vacío con `id` null. */
  name: string
}

/**
 * De qué se puede mover stock de un artículo. Lo que entra es de una variante a la venta; para sacar o contar valen
 * también las desactivadas y lo que no se repartió, si queda algo. Sin variantes, el artículo solo.
 */
export function variantChoices(product: Product, entering: boolean): VariantChoice[] {
  const left = (id: number | null) => !entering && stockOf(product, null, id).onHand > 0
  const list: VariantChoice[] = product.variants.filter(v => v.active || left(v.id)).map(({ id, name }) => ({ id, name }))
  if (!product.variants.some(v => v.active) || left(null)) list.push({ id: null, name: "" })
  return list
}
