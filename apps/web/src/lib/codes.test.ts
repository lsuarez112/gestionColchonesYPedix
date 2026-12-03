import assert from "node:assert/strict"
import { test } from "node:test"
import { findProduct, parseCode } from "./codes.ts"

test("lee los QR propios y los códigos sueltos", () => {
  assert.deepEqual(parseCode("https://x.com/escanear?articulo=COL-140"), { kind: "product", code: "COL-140" })
  assert.deepEqual(parseCode("https://x.com/escanear?pedido=12"), { kind: "order", id: 12 })
  assert.deepEqual(parseCode("https://x.com/escanear?documento=3"), { kind: "document", id: 3 })
  assert.deepEqual(parseCode(" 7790001112223 "), { kind: "product", code: "7790001112223" })
  assert.equal(parseCode("https://x.com/escanear?pedido=abc").kind, "product")
})

test("encuentra por SKU o código de fábrica", () => {
  const products = [{ sku: "COL-140", barcode: "0123456789012" }, { sku: "ALM", barcode: null }]
  assert.equal(findProduct(products, "col-140")?.sku, "COL-140")
  assert.equal(findProduct(products, "123456789012")?.sku, "COL-140")
  assert.equal(findProduct(products, "nada"), undefined)
})
