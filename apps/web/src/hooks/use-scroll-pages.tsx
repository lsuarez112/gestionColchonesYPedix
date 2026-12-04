import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react"

/**
 * Paginación por scroll: devuelve los primeros elementos y una marca para poner al final de la lista (dentro de un
 * contenedor `relative`). Cuando la marca está por verse, entra la tanda siguiente.
 */
export function useScrollPages<T>(items: T[], size = 30): [T[], ReactNode] {
  const [shown, setShown] = useState(size)
  // La clave vuelve a montar la marca: si después de cargar sigue a la vista, carga otra tanda.
  const more = items.length > shown && <EndMark key={shown} onVisible={() => setShown(n => n + size)} />
  return [items.slice(0, shown), more]
}

function EndMark({ onVisible }: { onVisible: () => void }) {
  const ref = useRef<HTMLSpanElement>(null)
  const visible = useEffectEvent(onVisible)
  useEffect(() => {
    const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) visible() })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  // Alta y hacia arriba: se ve antes de llegar al final, en la página o dentro de un ScrollArea.
  return <span ref={ref} aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-96 max-h-full w-px" />
}
