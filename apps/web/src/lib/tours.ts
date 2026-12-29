// Tutoriales por pantalla (components/layout/tour.tsx). Lo recorrido y si no quiere verlos más queda en la cuenta,
// así no vuelven a aparecer en otro equipo. Los textos están en data/tours.json.
import { request } from "@/api"
import TOURS from "@/data/tours.json"
import { currentUser } from "./session"

export type TourSection = keyof typeof TOURS.sections
export interface TourStep {
  target: string
  title: string
  content: string
  /** Si abajo no entra (el menú lateral ocupa todo el alto). */
  placement?: "top" | "right" | "bottom" | "left"
}

/** La pantalla según la ruta. El orden importa: lo más específico primero. */
const SECTIONS: [RegExp, TourSection][] = [
  [/^\/hoy/, "hoy"],
  [/^\/alertas/, "alertas"],
  [/^\/pedidos\/(nuevo|\d+\/editar)/, "pedido"],
  [/^\/pedidos$/, "pedidos"],
  [/^\/cobros/, "cobros"],
  [/^\/escanear/, "escanear"],
  [/^\/stock/, "stock"],
  [/^\/catalogo\/[^/]+\/variantes/, "variantes"],
  [/^\/catalogo/, "catalogo"],
  [/^\/documentos/, "documentos"],
  [/^\/vendedores\/[^/]+/, "vendedor"],
  [/^\/vendedores/, "vendedores"],
  [/^\/reportes/, "reportes"],
  [/^\/configuracion/, "configuracion"],
]

export const sectionFor = (pathname: string) => SECTIONS.find(([path]) => path.test(pathname))?.[1] ?? null

/** Los pasos cuyo elemento está a la vista: sin permiso, en el teléfono o con la lista vacía, algunos no están. */
export function stepsOnScreen(section: TourSection): TourStep[] {
  return (TOURS.sections[section] as TourStep[]).filter(step => {
    const el = document.querySelector(`[data-tour="${step.target}"]`)
    return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden"
  })
}

export const toursState = () => currentUser()?.tours ?? { off: false, seen: [] }

/** Se aplica enseguida en la sesión; si no llega al servidor, la próxima vez se vuelve a ofrecer. */
export async function saveTours(change: { seen?: TourSection; off?: boolean }) {
  const user = currentUser()
  if (!user) return
  const before = toursState()
  user.tours = {
    off: change.off ?? before.off,
    seen: change.seen && !before.seen.includes(change.seen) ? [...before.seen, change.seen] : before.seen,
  }
  try {
    user.tours = await request<typeof user.tours>("POST", "/auth/tours", change)
  } catch {
    // Sin conexión: queda en esta sesión.
  }
}

const REPLAY = "tour:replay"
/** Recorre el tutorial de la pantalla actual, aunque esté apagado. */
export const replayTour = () => window.dispatchEvent(new Event(REPLAY))
export const onReplayTour = (listener: () => void) => {
  window.addEventListener(REPLAY, listener)
  return () => window.removeEventListener(REPLAY, listener)
}
