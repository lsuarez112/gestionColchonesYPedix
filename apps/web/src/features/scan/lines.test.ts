import assert from "node:assert/strict"
import { test } from "node:test"
import { addUnit, pending, unsaved } from "./lines.ts"

const line = (sku: string, quantity: number) => ({ sku, quantity })

test("cada lectura suma una unidad y lo nuevo va arriba", () => {
  assert.deepEqual(addUnit(addUnit(addUnit([], { sku: "A" }), { sku: "B" }), { sku: "A" }), [line("B", 1), line("A", 2)])
  // Cada variante va en su renglón.
  const variants = addUnit(addUnit(addUnit([], { sku: "A", variantId: 1 }), { sku: "A", variantId: 2 }), { sku: "A", variantId: 1 })
  assert.deepEqual(variants, [{ sku: "A", variantId: 2, quantity: 1 }, { sku: "A", variantId: 1, quantity: 2 }])
})

test("después de guardar queda solo lo que no entró en el documento", () => {
  assert.deepEqual(unsaved("entry", [line("A", 3), line("B", 1)], [line("A", 2), line("B", 1)]), [line("A", 1)])
  assert.deepEqual(unsaved("entry", [line("A", 3), line("B", 1)], [line("A", 3)]), [line("B", 1)])
  assert.deepEqual(unsaved("count", [line("A", 3), line("B", 0)], [line("A", 2), line("B", 0)]), [line("A", 3)])
  assert.deepEqual(unsaved("count", [line("B", 0)], []), [line("B", 0)])
})

test("cuenta lo que falta tildar", () => {
  assert.equal(pending([line("A", 2), line("B", 1)], { A: 1 }), 2)
  assert.equal(pending([line("A", 2)], { A: 5 }), 0)
})
