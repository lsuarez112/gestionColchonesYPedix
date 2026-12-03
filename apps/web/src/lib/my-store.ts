// Tienda en la que está parado el usuario: se elige una vez y la recuerda este equipo.
import { useState } from "react"
import { getStores, useData } from "@/api"

const KEY = "gestor:tienda"

/** Id de la tienda elegida ("" si todavía no hay tiendas) y cómo cambiarla. */
export function useMyStore(): [string, (id: string) => void] {
  const stores = useData(getStores).filter(s => s.active)
  const [chosen, setChosen] = useState(() => {
    try {
      return localStorage.getItem(KEY)
    } catch {
      return null
    }
  })
  const choose = (id: string) => {
    setChosen(id)
    try {
      localStorage.setItem(KEY, id)
    } catch {
      // sin almacenamiento: vale hasta cerrar la pantalla
    }
  }
  return [stores.find(s => s.id === chosen)?.id ?? stores[0]?.id ?? "", choose]
}
