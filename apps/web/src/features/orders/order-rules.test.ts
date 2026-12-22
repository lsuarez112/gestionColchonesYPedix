import assert from "node:assert/strict"
import { test } from "node:test"
import { coveringStore, nextStatus, normalizeDni, normalizePhone } from "./order-rules.ts"

test("el paso siguiente según la entrega", () => {
  const steps = (deliveryMethod: "delivery" | "pickup") =>
    (["pending", "confirmed", "dispatched", "delivered", "cancelled"] as const).map(status => nextStatus({ status, deliveryMethod }))
  assert.deepEqual(steps("delivery"), ["confirmed", "dispatched", "delivered", null, null])
  assert.deepEqual(steps("pickup"), ["confirmed", "delivered", "delivered", null, null])
})

test("elige la primera tienda que cubre todo", () => {
  const stock: Record<string, number> = { "a/x": 5, "a/y": 0, "b/x": 2, "b/y": 1 }
  const available = ({ sku }: { sku: string }, id: string) => stock[`${id}/${sku}`] ?? 0
  assert.equal(coveringStore(["a", "b"], [{ sku: "x", quantity: 2 }], available), "a")
  assert.equal(coveringStore(["a", "b"], [{ sku: "x", quantity: 2 }, { sku: "y", quantity: 1 }], available), "b")
  assert.equal(coveringStore(["a", "b"], [{ sku: "y", quantity: 2 }], available), undefined)
})

test("DNI", () => {
  assert.equal(normalizeDni("12.345.678"), "12345678")
  assert.equal(normalizeDni(" 5 123 456 "), "5123456")
  assert.equal(normalizeDni(" "), "")
  assert.equal(normalizeDni("123456"), null)
  assert.equal(normalizeDni("20-12345678-3"), null)
})

test("teléfonos", () => {
  assert.equal(normalizePhone("351 555-0142"), "5493515550142")
  assert.equal(normalizePhone("0351 555 0142"), "5493515550142")
  assert.equal(normalizePhone("+54 9 351 555-0142"), "5493515550142")
  assert.equal(normalizePhone("+598 94 123 456"), "59894123456")
  assert.equal(normalizePhone("0351 15 555 0142"), null)
  assert.equal(normalizePhone("5550142"), null)
})
