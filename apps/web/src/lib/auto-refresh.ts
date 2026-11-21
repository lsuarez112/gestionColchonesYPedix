// Cuándo se vuelven a leer las tiendas solas: apagado, cada N minutos o todos los días a una hora fija.
// Es una preferencia de este equipo (localStorage), no de la cuenta.
import { useEffect, useState, useSyncExternalStore } from "react"

export type RefreshMode = "off" | "interval" | "daily"
export interface RefreshSchedule {
  mode: RefreshMode
  /** Cada cuántos minutos, en modo intervalo. */
  minutes: number
  /** "HH:MM", en modo hora fija. */
  time: string
}

export const INTERVALS = [5, 15, 30, 60] as const
const KEY = "gestor:actualizacion"
const DEFAULT: RefreshSchedule = { mode: "interval", minutes: 15, time: "08:00" }

const listeners = new Set<() => void>()
let cached: RefreshSchedule | null = null

function read(): RefreshSchedule {
  if (cached) return cached
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<RefreshSchedule> | null
    cached = { ...DEFAULT, ...raw }
  } catch {
    cached = DEFAULT
  }
  return cached
}

export function setRefreshSchedule(next: Partial<RefreshSchedule>) {
  cached = { ...read(), ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(cached))
  } catch {
    // sin almacenamiento: vale hasta cerrar la pestaña
  }
  for (const l of listeners) l()
}

export function useRefreshSchedule() {
  return useSyncExternalStore(
    cb => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    read,
  )
}

/** Próxima lectura automática a partir de `from` (la última lectura), o null si está apagado. */
export function nextRun(schedule: RefreshSchedule, from: Date, now = new Date()): Date | null {
  if (schedule.mode === "off") return null
  if (schedule.mode === "interval") {
    const next = new Date(from.getTime() + schedule.minutes * 60_000)
    return next < now ? now : next
  }
  const [h, m] = schedule.time.split(":").map(Number)
  const next = new Date(now)
  next.setHours(h, m, 0, 0)
  if (next <= now) next.setDate(next.getDate() + 1)
  return next
}

/** Dispara `refresh` cuando toca. `lastRead` es la última lectura (manual o automática). */
export function useAutoRefresh(refresh: () => void, lastRead: Date) {
  const schedule = useRefreshSchedule()
  const at = nextRun(schedule, lastRead)
  const time = at?.getTime() ?? null
  useEffect(() => {
    if (time === null) return
    // setTimeout no aguanta más de ~24 días; una hora fija nunca pasa de 24 h.
    const timer = window.setTimeout(refresh, Math.max(0, time - Date.now()))
    return () => window.clearTimeout(timer)
  }, [time, refresh])
  return at
}

/** Un reloj que avanza cada `ms` (para "hace X min" que no quede congelado). */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return now
}
