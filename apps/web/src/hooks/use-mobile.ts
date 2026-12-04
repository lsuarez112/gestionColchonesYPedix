import { useSyncExternalStore } from "react"

const query = window.matchMedia("(max-width: 767px)")
const subscribe = (onChange: () => void) => {
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** Vale desde el primer dibujo: el teléfono no arma antes la versión de escritorio. */
export const useIsMobile = () => useSyncExternalStore(subscribe, () => query.matches)
