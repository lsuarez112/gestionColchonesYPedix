// Caché de detalles por id, para lo que una modal pide aparte de la lista. Se puede pedir antes de abrir (al pasar
// el mouse, enfocar o apretar): dos pedidos iguales a la vez son uno solo. Cada id tiene su propia entrada, así que
// nunca se ve lo de otro registro.

export interface Detail<T> {
  /** Lo último que se leyó de este id; sigue a la vista mientras se relee. */
  value?: T
  failed: boolean
}
type Entry<T> = Detail<T> & { loading: boolean; version: number; at: number }

/** `version`: la de los datos de la app. Si cambió (se guardó algo) o pasó `staleMs`, `load` vuelve a pedir. */
export function createDetailCache<K, T>(read: (key: K) => Promise<T>, version: () => number, staleMs = 30_000) {
  const entries = new Map<K, Entry<T>>()
  const listeners = new Set<() => void>()
  const set = (key: K, entry: Entry<T>) => {
    entries.set(key, entry)
    for (const listener of listeners) listener()
  }

  return {
    get: (key: K): Detail<T> | undefined => entries.get(key),
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    load: (key: K) => {
      const now = version(), before = entries.get(key)
      if (before?.version === now && (before.loading || (!before.failed && Date.now() - before.at < staleMs))) return
      const entry: Entry<T> = { value: before?.value, failed: false, loading: true, version: now, at: Date.now() }
      // Si mientras tanto se pidió de nuevo, esta respuesta ya es vieja.
      const settle = (result: Partial<Entry<T>>) => {
        if (entries.get(key) === entry) set(key, { ...entry, loading: false, at: Date.now(), ...result })
      }
      set(key, entry)
      read(key).then(value => settle({ value }), () => settle({ failed: true }))
    },
  }
}
