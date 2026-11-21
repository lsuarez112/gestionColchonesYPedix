// Versión de los datos y cómo se vuelven a leer. Cada lectura (manual o automática) sube la versión: los
// recursos de la API piden de nuevo y la pantalla espera los datos nuevos sin volver a los esqueletos
// (transición de React), mientras la barra superior muestra que se está actualizando.
import { createContext, type ReactNode, use, useCallback, useContext, useMemo, useRef, useState, useTransition } from "react"
import { preload, setLatestVersion } from "./resource"

interface DataState {
  version: number
  /** Hay una lectura en curso (la pantalla sigue mostrando la anterior). */
  refreshing: boolean
  /** Última vez que se volvió a leer desde que se abrió la app; null si todavía no. */
  refreshedAt: Date | null
  refresh: () => void
}

const DataContext = createContext<DataState>({ version: 0, refreshing: false, refreshedAt: null, refresh: () => {} })

export function DataProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0)
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null)
  const [refreshing, startTransition] = useTransition()
  const next = useRef(0)

  const refresh = useCallback(() => {
    next.current += 1
    const v = next.current
    setLatestVersion(v)
    startTransition(() => {
      setVersion(v)
      setRefreshedAt(new Date())
    })
  }, [])

  const value = useMemo(() => ({ version, refreshing, refreshedAt, refresh }), [version, refreshing, refreshedAt, refresh])
  return <DataContext value={value}>{children}</DataContext>
}

/** Lee un recurso de la API en la versión vigente (suspende hasta que llegue). */
export function useData<T>(get: (version?: number) => Promise<T>): T {
  const { version } = useContext(DataContext)
  preload(version)
  return use(get(version))
}

/** Estado de la lectura y la acción de volver a leer. */
export const useDataRefresh = () => useContext(DataContext)
