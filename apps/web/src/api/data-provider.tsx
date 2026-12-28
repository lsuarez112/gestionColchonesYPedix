// Versión de los datos y cómo se vuelven a leer. Cada lectura (manual o automática) sube la versión: los
// recursos de la API piden de nuevo y la pantalla espera los datos nuevos sin volver a los esqueletos
// (transición de React), mientras la barra superior muestra que se está actualizando.
import { createContext, type ReactNode, use, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react"
import { type Changes, preload, setLatestVersion } from "./resource"

interface DataState {
  /** Hay una lectura en curso (la pantalla sigue mostrando la anterior). */
  refreshing: boolean
  /** Última vez que se volvió a leer desde que se abrió la app; null si todavía no. */
  refreshedAt: Date | null
  refresh: () => void
}

/** Aparte del resto: que empiece o termine una lectura no redibuja a quienes solo leen datos. */
const VersionContext = createContext(0)
const DataContext = createContext<DataState>({ refreshing: false, refreshedAt: null, refresh: () => {} })

let current: ((changes?: Changes) => void) | null = null
/** Vuelve a leer desde afuera de React (después de guardar). Con `changes`, solo eso: el resto queda como estaba. */
export const refreshData = (changes?: Changes) => current?.(changes)

/** Al volver a la app después de este tiempo, se releen los datos: otro pudo mover stock. */
const STALE_MS = 30_000

export function DataProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0)
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null)
  const [refreshing, startTransition] = useTransition()
  const next = useRef(0)

  const read = useCallback((changes?: Changes) => {
    next.current += 1
    const v = next.current
    setLatestVersion(v, changes)
    startTransition(() => {
      setVersion(v)
      // Una lectura parcial no atrasa la próxima completa.
      if (!changes) setRefreshedAt(new Date())
    })
  }, [])
  const refresh = useCallback(() => read(), [read])

  useEffect(() => {
    current = read
    let hiddenAt = 0
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now()
      else if (Date.now() - hiddenAt > STALE_MS) refresh()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      current = null
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [read, refresh])

  const value = useMemo(() => ({ refreshing, refreshedAt, refresh }), [refreshing, refreshedAt, refresh])
  return (
    <VersionContext value={version}>
      <DataContext value={value}>{children}</DataContext>
    </VersionContext>
  )
}

/** Lee un recurso de la API en la versión vigente (suspende hasta que llegue). */
export function useData<T>(get: (version?: number) => Promise<T>): T {
  // `use` y no `useContext`: si suspende, React (en desarrollo) creería que cambió el orden de los hooks.
  const version = use(VersionContext)
  preload(version)
  return use(get(version))
}

/** Cambia con cada lectura: para volver a pedir algo que no es un recurso compartido. */
export const useDataVersion = () => useContext(VersionContext)

/** Estado de la lectura y la acción de volver a leer. */
export const useDataRefresh = () => useContext(DataContext)
