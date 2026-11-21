// Avisos de la app (lo que acaba de pasar: "Lectura hecha", "Lo tomaste", "Deshacer"…).
// Store mínimo con la misma forma de llamada que Sonner; lo dibuja <Notifications> con la
// pila de KokonutUI. Se cierran solos, salvo mientras el usuario tiene la pila abierta.
import { useSyncExternalStore } from "react"

export type ToastTone = "neutral" | "success" | "error" | "warning" | "info"

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastItem {
  id: string
  title: string
  description?: string
  tone: ToastTone
  action?: ToastAction
  createdAt: number
}

export interface ToastOptions {
  description?: string
  action?: ToastAction
  /** ms visibles; por defecto 5 s, 8 s si tiene acción (hay que llegar a tocar "Deshacer"). */
  duration?: number
}

const MAX = 5
let items: ToastItem[] = []
const listeners = new Set<() => void>()
const timers = new Map<string, { timeout: number; endsAt: number; remaining: number }>()
let paused = false
let seq = 0

const emit = () => listeners.forEach(l => l())

function schedule(id: string, ms: number) {
  const timeout = window.setTimeout(() => dismissToast(id), ms)
  timers.set(id, { timeout, endsAt: Date.now() + ms, remaining: ms })
}

function show(tone: ToastTone, title: string, options: ToastOptions = {}) {
  const id = `t${++seq}`
  items = [{ id, title, tone, description: options.description, action: options.action, createdAt: Date.now() }, ...items].slice(0, MAX)
  const ms = options.duration ?? (options.action ? 8000 : tone === "error" ? 7000 : 5000)
  if (paused) timers.set(id, { timeout: 0, endsAt: 0, remaining: ms })
  else schedule(id, ms)
  emit()
  return id
}

export function dismissToast(id: string) {
  const t = timers.get(id)
  if (t) window.clearTimeout(t.timeout)
  timers.delete(id)
  if (!items.some(i => i.id === id)) return
  items = items.filter(i => i.id !== id)
  emit()
}

/** Mientras la pila está abierta (hover, foco o tocada) los avisos no se cierran solos. */
export function pauseToasts(pause: boolean) {
  if (pause === paused) return
  paused = pause
  for (const [id, t] of timers) {
    if (pause) {
      window.clearTimeout(t.timeout)
      timers.set(id, { ...t, timeout: 0, remaining: Math.max(1000, t.endsAt - Date.now()) })
    } else {
      schedule(id, t.remaining)
    }
  }
}

export const toast = Object.assign((title: string, options?: ToastOptions) => show("neutral", title, options), {
  success: (title: string, options?: ToastOptions) => show("success", title, options),
  error: (title: string, options?: ToastOptions) => show("error", title, options),
  warning: (title: string, options?: ToastOptions) => show("warning", title, options),
  info: (title: string, options?: ToastOptions) => show("info", title, options),
  dismiss: dismissToast,
})

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
export const useToasts = () => useSyncExternalStore(subscribe, () => items, () => items)
