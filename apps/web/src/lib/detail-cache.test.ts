import assert from "node:assert/strict"
import { test } from "node:test"
import { createDetailCache } from "./detail-cache.ts"

/** Cada lectura queda pendiente hasta que el test la resuelve. */
function setup(staleMs?: number) {
  const reads: { key: string; ok: (value: string) => void; fail: () => void }[] = []
  let version = 1
  const cache = createDetailCache<string, string>(key => new Promise((ok, no) => reads.push({ key, ok, fail: () => no(new Error("red")) })), () => version, staleMs)
  return { cache, reads, bump: () => void version++ }
}
const settle = () => new Promise(resolve => setImmediate(resolve))

test("adelantar el pedido y después abrir es una sola lectura", async () => {
  const { cache, reads } = setup()
  cache.load("A")
  cache.load("A")
  reads[0].ok("a")
  await settle()
  cache.load("A")
  assert.equal(reads.length, 1)
  assert.equal(cache.get("A")?.value, "a")
})

test("cada registro tiene lo suyo, aunque las respuestas lleguen cruzadas", async () => {
  const { cache, reads } = setup()
  cache.load("A")
  cache.load("B")
  reads[1].ok("b")
  await settle()
  assert.equal(cache.get("A")?.value, undefined)
  reads[0].ok("a")
  await settle()
  assert.deepEqual([cache.get("A")?.value, cache.get("B")?.value], ["a", "b"])
})

test("al guardar se relee, y una respuesta anterior no pisa a la nueva", async () => {
  const { cache, reads, bump } = setup()
  cache.load("A")
  bump()
  cache.load("A")
  reads[1].ok("nuevo")
  await settle()
  reads[0].ok("viejo")
  await settle()
  assert.equal(cache.get("A")?.value, "nuevo")
})

test("un error se puede reintentar; si ya había datos, quedan", async () => {
  const { cache, reads, bump } = setup()
  cache.load("A")
  reads[0].fail()
  await settle()
  assert.equal(cache.get("A")?.failed, true)
  cache.load("A")
  assert.equal(cache.get("A")?.failed, false)
  reads[1].ok("a")
  await settle()
  bump()
  cache.load("A")
  reads[2].fail()
  await settle()
  assert.equal(cache.get("A")?.value, "a")
})

test("vencido, vuelve a pedir sin dejar de mostrar lo que había", async () => {
  const { cache, reads } = setup(0)
  cache.load("A")
  reads[0].ok("a")
  await settle()
  cache.load("A")
  assert.equal(reads.length, 2)
  assert.equal(cache.get("A")?.value, "a")
})
