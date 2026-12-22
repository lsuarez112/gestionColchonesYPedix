// Cómo avisa este equipo que entró un pedido: un timbre y una notificación del sistema. Se guarda en el equipo
// (localStorage), igual que el permiso, que lo da cada navegador. Cuándo avisar lo decide
// components/layout/order-alerts.tsx.
import { useSyncExternalStore } from "react"
import type { Howl } from "howler"
import bell from "@/assets/bell.mp3"

export const TONES = ["bell", "ding", "chime", "alarm"] as const
export type Tone = (typeof TONES)[number]
export const VOLUMES = ["low", "medium", "high"] as const
export type Volume = (typeof VOLUMES)[number]
const LEVEL: Record<Volume, number> = { low: 0.3, medium: 0.65, high: 1 }

interface AlertSettings {
  sound: boolean
  tone: Tone
  volume: Volume
  /** Solo en los teléfonos que vibran (Android). */
  vibrate: boolean
  system: boolean
  /** Ya se le ofreció activarlas: no se insiste. */
  offered: boolean
}

const KEY = "gestor:avisos"
const DEFAULT: AlertSettings = { sound: true, tone: "bell", volume: "medium", vibrate: true, system: true, offered: false }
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
export const loadSound = () => (howl ??= import("howler").then(({ Howl }) => new Howl({ src: [bell] })))

/** Los demás sonidos se arman con el audio del navegador: [hz, desde, duración] de cada nota. */
const NOTES: Record<Exclude<Tone, "bell">, { wave: OscillatorType; notes: [number, number, number][] }> = {
  ding: { wave: "sine", notes: [[1318, 0, 0.9]] },
  chime: { wave: "sine", notes: [[988, 0, 0.5], [1318, 0.18, 0.9]] },
  alarm: { wave: "triangle", notes: [[1046, 0, 0.14], [1046, 0.22, 0.14], [1046, 0.44, 0.14], [1568, 0.66, 0.3]] },
}
let context: AudioContext | undefined

/** Suena el elegido, o el que se pasa (para escucharlo al elegirlo). */
export function ringBell(tone = alertSettings().tone, volume = alertSettings().volume) {
  const level = LEVEL[volume]
  if (tone === "bell") {
    void loadSound().then(sound => {
      sound.volume(level * 0.8)
      sound.play()
    })
    return
  }
  context ??= new AudioContext()
  if (context.state !== "running") void context.resume().catch(() => {})
  const { wave, notes } = NOTES[tone]
  for (const [hz, start, length] of notes) {
    const osc = context.createOscillator(), gain = context.createGain(), at = context.currentTime + start
    osc.type = wave
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.35 * level, at + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    osc.connect(gain).connect(context.destination)
    osc.start(at)
    osc.stop(at + length)
  }
}

export const canVibrate = () => typeof navigator !== "undefined" && "vibrate" in navigator

/** Suena y, si no se está mirando la app, muestra la notificación del sistema. Tocarla abre `url`. */
export async function alertOutside({ title, body, url }: { title: string; body: string; url: string }, open: (url: string) => void) {
  const { sound, vibrate, system } = alertSettings()
  // Sin ningún toque todavía, el navegador lo frenaría y sonaría recién con el primero.
  const audible = sound && navigator.userActivation?.hasBeenActive !== false
  if (audible) ringBell()
  if (vibrate && canVibrate()) navigator.vibrate([200, 100, 200])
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
