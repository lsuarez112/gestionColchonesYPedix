// Una sola regla para importes y tiempos (mockup/critica.md, Reportes):
// completo en indicadores y tablas, compacto solo dentro de los gráficos.
const INTEGER = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 })
const COMPACT = new Intl.NumberFormat("es-AR", { notation: "compact", maximumFractionDigits: 1 })
const DECIMAL = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 })

/** $ 1.143.900 */
export const formatCurrency = (n: number) => "$ " + INTEGER.format(Math.round(n))
/** $ 1,1 M — solo en gráficos */
export const formatCurrencyCompact = (n: number) => "$ " + COMPACT.format(n)
/** 12,5 % */
export const formatPercent = (n: number) => DECIMAL.format(n) + " %"
/** −6,1 % (con signo menos tipográfico) */
export const formatSignedPercent = (n: number) => (n < 0 ? "−" : "") + formatPercent(Math.abs(n))

/** Completa los marcadores {así} de un texto. */
export const fill = (text: string, values: object) =>
  text.replace(/\{(\w+)\}/g, (marker, key: string) => String((values as Record<string, unknown>)[key] ?? marker))

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "recién", "hace 4 min", "hace 3 h", "hace 2 días" */
export function timeAgo(minutes: number) {
  if (minutes < 1) return "recién"
  if (minutes < 60) return `hace ${Math.round(minutes)} min`
  if (minutes < 1440) return `hace ${Math.floor(minutes / 60)} h`
  return `hace ${plural(Math.floor(minutes / 1440), "día", "días")}`
}

/** Tiempo de espera: "45 min", "5 h 31 min", "21 h", "2 d 3 h" */
export function formatDuration(minutes: number) {
  if (minutes < 60) return `${Math.round(minutes)} min`
  if (minutes < 1440) {
    const h = Math.floor(minutes / 60), m = Math.floor(minutes % 60)
    return minutes < 600 && m >= 1 ? `${h} h ${m} min` : `${h} h`
  }
  const d = Math.floor(minutes / 1440), h = Math.floor((minutes % 1440) / 60)
  return h ? `${d} d ${h} h` : `${d} d`
}

/** Para leer de corrido: "20 minutos", "3 horas", "7 días". Sin abreviar, porque va dentro de una frase. */
export function formatSince(minutes: number) {
  const [count, unit] = minutes < 60 ? [Math.max(1, Math.round(minutes)), ["minuto", "minutos"]] : minutes < 1440 ? [Math.floor(minutes / 60), ["hora", "horas"]] : [Math.floor(minutes / 1440), ["día", "días"]]
  return `${count} ${unit[count === 1 ? 0 : 1]}`
}

const DAY_MONTH = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit" })
const TIME = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })
const LONG_DATE = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" })

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** Días calendario entre la fecha y hoy (0 = hoy). */
export const daysAgo = (d: Date, now = new Date()) => Math.round((startOfDay(now).getTime() - startOfDay(d).getTime()) / 864e5)

/** "Hoy, 13:56" · "Ayer, 18:40" · "14/11, 10:05" */
export function formatShortDate(d: Date, now = new Date()) {
  const days = daysAgo(d, now)
  return `${days === 0 ? "Hoy" : days === 1 ? "Ayer" : DAY_MONTH.format(d)}, ${TIME.format(d)}`
}

/** "ayer a las 18:40" — para "Sin datos desde …" */
export function formatLastRead(minutesAgo: number, now = new Date()) {
  const d = new Date(now.getTime() - minutesAgo * 6e4), days = daysAgo(d, now)
  const day = days === 0 ? "hoy" : days === 1 ? "ayer" : `el ${DAY_MONTH.format(d)}`
  return `${day} a las ${TIME.format(d)}`
}

/** "Martes, 17 de noviembre" */
export const formatLongDate = (d: Date) => {
  const s = LONG_DATE.format(d)
  return s.charAt(0).toUpperCase() + s.slice(1)
}
export const formatTime = (d: Date) => TIME.format(d)
export const formatDayMonth = (d: Date) => DAY_MONTH.format(d)

/** "Casa Villa María" → "CV" (ignora palabras de 2 letras o menos). */
export const initials = (name: string) =>
  name.split(" ").filter(p => p.length > 2).slice(0, 2).map(p => p[0]).join("").toUpperCase()

/** 5493515550142 → +54 9 351 555-0142 */
export const formatPhone = (t: string) => "+" + t.replace(/^(\d{2})(\d)(\d{3})(\d{3})(\d+)$/, "$1 $2 $3 $4-$5")

/** Enlace de WhatsApp con el mensaje ya escrito. */
export const whatsappUrl = (phone: string, text: string) => `https://wa.me/${encodeURIComponent(phone)}?text=${encodeURIComponent(text)}`
