// Capa flotante para los tooltips de los gráficos (agregado al código de BKlit).
//
// BKlit monta el tooltip dentro del contenedor del gráfico. Dentro de una tarjeta
// (overflow-hidden) o de un ScrollArea el tooltip queda recortado, y subir el z-index no
// alcanza: el recorte lo hace el overflow del ancestro, no el orden de apilado.
// Esta capa vive en <body>, es `position: fixed` y copia el rectángulo del contenedor, así
// las coordenadas que calcula BKlit (relativas al contenedor) siguen valiendo, pero el
// tooltip ya no lo recorta nadie.

import { type RefObject, useLayoutEffect, useState } from "react"
import { useChartPortalContainer } from "./chart-context"

interface Overlay {
  element: HTMLDivElement
  users: number
  dispose: () => void
}

const overlays = new WeakMap<HTMLElement, Overlay>()

function acquireOverlay(container: HTMLElement): HTMLDivElement {
  let overlay = overlays.get(container)
  if (!overlay) {
    const element = document.createElement("div")
    element.dataset.slot = "chart-overlay"
    Object.assign(element.style, {
      position: "fixed",
      left: "0px",
      top: "0px",
      pointerEvents: "none",
      zIndex: "50",
    })
    document.body.appendChild(element)

    const sync = () => {
      const rect = container.getBoundingClientRect()
      element.style.transform = `translate(${rect.left}px, ${rect.top}px)`
      element.style.width = `${rect.width}px`
      element.style.height = `${rect.height}px`
    }
    sync()
    // Scroll en captura: también se entera del scroll de un ScrollArea, no solo del de la página.
    const resize = new ResizeObserver(sync)
    resize.observe(container)
    window.addEventListener("scroll", sync, { capture: true, passive: true })
    window.addEventListener("resize", sync)
    container.addEventListener("pointerenter", sync)

    overlay = {
      element,
      users: 0,
      dispose: () => {
        resize.disconnect()
        window.removeEventListener("scroll", sync, { capture: true })
        window.removeEventListener("resize", sync)
        container.removeEventListener("pointerenter", sync)
        element.remove()
      },
    }
    overlays.set(container, overlay)
  }
  overlay.users++
  return overlay.element
}

function releaseOverlay(container: HTMLElement) {
  const overlay = overlays.get(container)
  if (!overlay) return
  overlay.users--
  if (overlay.users <= 0) {
    overlay.dispose()
    overlays.delete(container)
  }
}

/** Como `useChartPortalContainer`, pero devuelve la capa flotante que copia al contenedor. */
export function useChartOverlayContainer<T extends HTMLElement>(containerRef: RefObject<T | null> | undefined): HTMLElement | null {
  const container = useChartPortalContainer(containerRef)
  const [overlay, setOverlay] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!container) return
    setOverlay(acquireOverlay(container))
    return () => {
      releaseOverlay(container)
      setOverlay(null)
    }
  }, [container])
  return overlay
}
