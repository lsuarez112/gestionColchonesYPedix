// Recursos de la API con versión: la misma versión devuelve siempre la misma promesa (para `use()` dentro
// de Suspense); una versión nueva vuelve a pedir. Si una relectura falla (sin señal en el depósito), queda
// en pantalla lo último que se leyó; si falla la primera, el error queda guardado para esa versión (la pantalla
// de error se muestra una vez, sin volver a pedir en cada render) y se reintenta con la próxima lectura.
import { toast } from "@/lib/toast"

let latest = 0

/** La versión más nueva pedida; las lecturas sin versión explícita la usan. */
export function setLatestVersion(version: number) {
  latest = Math.max(latest, version)
}

type Tracked<T> = Promise<T> & { status?: "fulfilled" | "rejected"; value?: T; reason?: unknown }
const all: ((version: number) => Promise<unknown>)[] = []
let warned = 0

export function resource<T>(load: () => Promise<T>): (version?: number) => Promise<T> {
  const cache = new Map<number, Tracked<T>>()
  let last: { value: T } | undefined
  const get = (version = latest) => {
    let promise = cache.get(version)
    if (!promise) {
      const created: Tracked<T> = load().catch((error: unknown) => {
        if (!last) throw error
        // Un solo aviso por lectura, aunque fallen todos los recursos.
        if (warned !== version) toast.error("No se pudo actualizar", { description: error instanceof Error ? error.message : undefined })
        warned = version
        return last.value
      })
      created.then(
        value => {
          last = { value }
          // Convención de React: una promesa marcada como resuelta la lee `use()` sin volver a suspender.
          created.status = "fulfilled"
          created.value = value
        },
        (error: unknown) => {
          created.status = "rejected"
          created.reason = error
        },
      )
      promise = created
      cache.set(version, promise)
      // Solo hace falta la vigente y la anterior (la que sigue en pantalla mientras llega la nueva).
      for (const key of cache.keys()) if (key < version - 1) cache.delete(key)
    }
    return promise
  }
  all.push(get)
  return get
}

/** Pide todos los recursos de una versión a la vez: una pantalla espera una sola vez, no uno por uno. */
export function preload(version: number) {
  for (const get of all) void get(version).catch(() => {})
}
