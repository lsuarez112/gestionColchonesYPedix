// Recursos de la API con versión: la misma versión devuelve siempre la misma promesa (para `use()` dentro
// de Suspense); una versión nueva vuelve a pedir.
//
// SIMULADO: hasta que exista el backend, cada lectura tarda como una red real para ver los esqueletos
// y el indicador de actualización. Todas las lecturas de una versión esperan juntas (como una sola
// respuesta), así una pantalla que lee cuatro recursos no los espera en fila. Con el backend, `wait`
// desaparece y `load` pasa a ser el fetch.
const FIRST_LOAD_MS = 900
const REFRESH_MS = 700

let latest = 0
const gates = new Map<number, Promise<void>>()

/** La versión más nueva pedida; las lecturas sin versión explícita la usan. */
export function setLatestVersion(version: number) {
  latest = Math.max(latest, version)
}

function wait(version: number) {
  let gate = gates.get(version)
  if (!gate) {
    gate = new Promise(resolve => setTimeout(resolve, version === 0 ? FIRST_LOAD_MS : REFRESH_MS))
    gates.set(version, gate)
  }
  return gate
}

type Tracked<T> = Promise<T> & { status?: "fulfilled"; value?: T }
const all: ((version: number) => Promise<unknown>)[] = []

export function resource<T>(load: () => T): (version?: number) => Promise<T> {
  const cache = new Map<number, Tracked<T>>()
  const get = (version = latest) => {
    let promise = cache.get(version)
    if (!promise) {
      const created: Tracked<T> = wait(version).then(load)
      // Convención de React: una promesa marcada como resuelta la lee `use()` sin volver a suspender.
      created.then(value => {
        created.status = "fulfilled"
        created.value = value
      })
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
  for (const get of all) void get(version)
}
