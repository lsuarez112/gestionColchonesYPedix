// Cómo avisa este equipo que entró un pedido: un timbre y una notificación del sistema. Se guarda en el equipo
// (localStorage), igual que el permiso, que lo da cada navegador. Cuándo avisar lo decide
// components/layout/order-alerts.tsx.
import { useSyncExternalStore } from "react"
import type { Howl } from "howler"
import bell from "@/assets/bell.mp3"

interface AlertSettings {
  sound: boolean
  system: boolean
  /** Ya se le ofreció activarlas: no se insiste. */
  offered: boolean
}

const KEY = "gestor:avisos"
const DEFAULT: AlertSettings = { sound: true, system: true, offered: false }
const listeners = new Set<() => void>()
let cached: AlertSettings | null = null

export function alertSettings(): AlertSettings {
  if (cached) return cached
  try {
    cached = { ...DEFAULT, ...(JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<AlertSettings> | null) }
  } catch {
    cached = DEFAULT
  }
  return cached
}

export function setAlertSettings(next: Partial<AlertSettings>) {
  cached = { ...alertSettings(), ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(cached))
  } catch {
    // sin almacenamiento: vale hasta cerrar la pestaña
  }
  for (const l of listeners) l()
}

export const useAlertSettings = () =>
  useSyncExternalStore(cb => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, alertSettings)

/** "unsupported": el iPhone solo las permite con la app agregada a la pantalla de inicio. */
export const systemPermission = () => ("Notification" in window ? Notification.permission : "unsupported")

/** Pide el permiso del navegador. Solo funciona desde un toque del usuario. */
export async function enableSystemAlerts() {
  const granted = "Notification" in window && (await Notification.requestPermission()) === "granted"
  setAlertSettings({ system: true })
  return granted
}

let howl: Promise<Howl> | undefined
/** Se carga al abrir la app y no al sonar: el navegador habilita el audio con el primer toque, y Howler tiene que verlo. */
export const loadSound = () => (howl ??= import("howler").then(({ Howl }) => new Howl({ src: [bell], volume: 0.7 })))
export const ringBell = () => void loadSound().then(sound => sound.play())

/** Suena y, si no se está mirando la app, muestra la notificación del sistema. Tocarla abre `url`. */
export async function alertOutside({ title, body, url }: { title: string; body: string; url: string }, open: (url: string) => void) {
  const { sound, system } = alertSettings()
  // Sin ningún toque todavía, el navegador lo frenaría y sonaría recién con el primero.
  const audible = sound && navigator.userActivation?.hasBeenActive !== false
  if (audible) ringBell()
  if (!system || systemPermission() !== "granted" || document.hasFocus()) return

  const options = { body, tag: url, icon: "/icon-192.png", silent: audible, data: { url } }
  const worker = await navigator.serviceWorker?.getRegistration()
  // En Android solo se puede desde el service worker; el toque lo atiende public/notificaciones.js.
  if (worker?.active) return worker.showNotification(title, options)
  const notification = new Notification(title, options)
  notification.onclick = () => {
    window.focus()
    notification.close()
    open(url)
  }
}
