import { useEffect, useEffectEvent, type ReactNode } from "react"
import { createPortal } from "react-dom"

/** Al montarse, imprime solo su contenido (index.css oculta el resto) y avisa al terminar para desmontarlo. */
export function PrintPortal({ children, onDone }: { children: ReactNode; onDone: () => void }) {
  const done = useEffectEvent(onDone)
  useEffect(() => {
    const finish = () => done()
    window.addEventListener("afterprint", finish)
    const id = requestAnimationFrame(() => window.print())
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener("afterprint", finish)
    }
  }, [])
  return createPortal(<div id="print-root">{children}</div>, document.body)
}
