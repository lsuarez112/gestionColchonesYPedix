// Lo que se está escaneando (listas sin confirmar y pedidos a medio preparar). Vive en el equipo: sobrevive a
// recargar, a cerrar la app y a que el teléfono la saque de memoria.
import { useEffect, useState } from "react"
import { newRequestId, type DocumentType } from "@/api"
import type { Line, Picked } from "./lines"

const KEY = "gestor:escaneo"

export type Mode = "consult" | DocumentType

export interface Draft {
  requestId: string
  /** Tienda donde se empezó la lista: cambiarla en otra pantalla no mueve lo ya leído. */
  storeId: string
  /** Destino de un traslado. */
  toStoreId: string
  notes: string
  lines: Line[]
}

interface ScanSession {
  mode: Mode
  drafts: Partial<Record<DocumentType, Draft>>
  /** Unidades tildadas de cada pedido o traslado. */
  picks: Record<string, Picked>
}

export const newDraft = (storeId: string): Draft => ({ requestId: newRequestId(), storeId, toStoreId: "", notes: "", lines: [] })

function load(): ScanSession {
  const empty: ScanSession = { mode: "consult", drafts: {}, picks: {} }
  try {
    const saved = { ...empty, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ScanSession>) }
    // Se vuelve a la lista solo si quedó algo sin confirmar.
    const unfinished = saved.mode !== "consult" && saved.drafts[saved.mode]?.lines.length
    return unfinished ? saved : { ...saved, mode: "consult" }
  } catch {
    return empty
  }
}

export function useScanSession() {
  const [session, setSession] = useState(load)
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(session))
    } catch {
      // sin almacenamiento: vale hasta cerrar la pantalla
    }
  }, [session])
  return [session, setSession] as const
}
