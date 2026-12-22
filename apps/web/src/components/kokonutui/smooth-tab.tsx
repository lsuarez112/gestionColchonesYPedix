/**
 * Pestañas con indicador que se desliza y paneles que se arrastran con el dedo.
 * Adaptado de KokonutUI "Smooth Tab" (MIT, @dorianbaffier) a los tokens de la app:
 * - El indicador es el de las pestañas de shadcn (fondo, sombra chica); el rótulo activo se pinta con
 *   una copia recortada al indicador, así el color es exacto en cada punto del recorrido.
 * - El alto del visor sigue al panel activo (interpolado durante el arrastre): una pestaña corta no
 *   hereda el alto de la más larga.
 * - El arrastre es solo táctil: con mouse, arrastrar selecciona texto como siempre. No arranca sobre
 *   campos, gráficos ni zonas con scroll horizontal (tablas).
 * - En el teléfono la lista hace scroll lateral con un desvanecido que avisa que hay más.
 */
import type { LucideIcon } from "lucide-react"
import { type AnimationPlaybackControls, animate, useMotionValue } from "motion/react"
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { durations, easings, springs } from "@/lib/motion"
import { cn } from "@/lib/utils"

export interface SmoothTabItem {
  id: string
  title: string
  icon?: LucideIcon
  /** A la derecha del rótulo (un contador). */
  badge?: ReactNode
  /** Panel de la pestaña. Si ninguna lo tiene, el componente es solo la lista (la vista la pinta el padre). */
  content?: ReactNode
}

export interface SmoothTabProps {
  items: SmoothTabItem[]
  /** Pestaña elegida, controlada. Va con `onChange`. */
  value?: string
  defaultValue?: string
  onChange?: (id: string) => void
  /** Nombre accesible de la lista. */
  label: string
  /** En la misma fila que la lista, a la derecha (p. ej. el período). */
  aside?: ReactNode
  className?: string
}

// Más allá de la primera o la última, el panel se mueve esta fracción del arrastre.
const RUBBER_BAND = 0.35
// Soltar a esta velocidad (px/ms) cambia de pestaña aunque el arrastre haya sido corto.
const SWIPE_VELOCITY = 0.11
// Movimiento antes de decidir entre arrastre horizontal y scroll vertical.
const AXIS_LOCK = 6
// La velocidad al soltar se mide solo sobre el último tramo.
const VELOCITY_WINDOW = 100
// Un panel a una pestaña de distancia se ve a esta opacidad mientras entra.
const NEIGHBOUR_OPACITY = 0.35
// Donde no arranca un arrastre: campos, gráficos y lo marcado a mano.
const NO_SWIPE = "input, textarea, select, [contenteditable='true'], [role='slider'], svg, canvas, [data-no-swipe]"

interface Rect {
  left: number
  width: number
  top: number
  height: number
}

interface Drag {
  pointerId: number
  startX: number
  startY: number
  startProgress: number
  axis: "x" | "y" | null
  width: number
  samples: { x: number; t: number }[]
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)

/** El indicador en una posición fraccionaria; al pasarse de un extremo se aplasta contra la pared. */
function indicatorRect(rects: Rect[], progress: number): Rect | null {
  const last = rects.length - 1
  if (last < 0) return null
  const p = clamp(progress, 0, last)
  const i = Math.min(Math.floor(p), Math.max(last - 1, 0))
  const a = rects[i]
  const b = rects[Math.min(i + 1, last)]
  const t = p - i
  let left = lerp(a.left, b.left, t)
  let width = lerp(a.width, b.width, t)
  const over = progress < 0 ? -progress : progress - last
  if (over > 0) {
    const squash = width * Math.min(over, 0.5) * 0.4
    width -= squash
    if (progress > last) left += squash
  }
  return { left, width, top: a.top, height: a.height }
}

function rubberBand(raw: number, last: number) {
  if (raw < 0) return raw * RUBBER_BAND
  if (raw > last) return last + (raw - last) * RUBBER_BAND
  return raw
}

/** ¿El gesto empezó sobre algo que tiene su propio arrastre (un campo, un gráfico, una tabla con scroll lateral)? */
function startsOnOwnGesture(target: EventTarget | null, stop: HTMLElement) {
  if (!(target instanceof Element) || target.closest(NO_SWIPE)) return true
  for (let el: Element | null = target; el && el !== stop; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const { overflowX } = getComputedStyle(el)
      if (overflowX === "auto" || overflowX === "scroll") return true
    }
  }
  return false
}

export function SmoothTab({ items, value, defaultValue, onChange, label, aside, className }: SmoothTabProps) {
  const count = items.length
  const hasPanels = items.some(item => item.content !== undefined)
  const indexOf = (id: string | undefined) => Math.max(items.findIndex(item => item.id === id), 0)

  const [uncontrolled, setUncontrolled] = useState(() => indexOf(defaultValue))
  const selected = value === undefined ? clamp(uncontrolled, 0, Math.max(count - 1, 0)) : indexOf(value)
  // Se toma una vez: React no reescribe los estilos que se pintan a mano.
  const [initial] = useState(selected)

  // Posición fraccionaria (0 … count - 1, más allá al estirar). Mueve paneles, indicador y recorte sin re-render.
  const progress = useMotionValue(selected)

  const baseId = useId()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const tablistRef = useRef<HTMLDivElement>(null)
  const indicatorRef = useRef<HTMLSpanElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const panelRefs = useRef<(HTMLDivElement | null)[]>([])
  const rects = useRef<Rect[]>([])
  const heights = useRef<number[]>([])
  const listSize = useRef({ width: 0, height: 0 })
  const radius = useRef(0)
  const anim = useRef<AnimationPlaybackControls | null>(null)
  const target = useRef(selected)
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const reducedMotion = useRef(false)
  const latest = useRef({ count, items, selected, onChange })
  latest.current = { count, items, selected, onChange }

  const paint = useCallback(
    (p: number) => {
      const r = indicatorRect(rects.current, p)
      if (r) {
        const indicator = indicatorRef.current
        if (indicator) {
          indicator.style.transform = `translate3d(${r.left}px, ${r.top}px, 0)`
          indicator.style.width = `${r.width}px`
          indicator.style.height = `${r.height}px`
        }
        const overlay = overlayRef.current
        if (overlay) {
          const right = listSize.current.width - r.left - r.width
          const bottom = listSize.current.height - r.top - r.height
          overlay.style.clipPath = `inset(${r.top}px ${right}px ${bottom}px ${r.left}px round ${radius.current}px)`
        }
      }
      if (!hasPanels) return
      const track = trackRef.current
      if (track) track.style.transform = `translate3d(${(-p * 100) / count}%, 0, 0)`
      panelRefs.current.forEach((panel, i) => {
        if (panel) panel.style.opacity = String(1 - Math.min(Math.abs(p - i), 1) * (1 - NEIGHBOUR_OPACITY))
      })
      // El visor toma el alto del panel a la vista; entre dos, el intermedio.
      const viewport = viewportRef.current
      const h = heights.current
      if (viewport && h.length === count) {
        const q = clamp(p, 0, count - 1)
        const i = Math.min(Math.floor(q), count - 1)
        viewport.style.height = `${lerp(h[i], h[Math.min(i + 1, count - 1)], q - i)}px`
      }
    },
    [count, hasPanels],
  )

  // Medir pestañas y paneles antes de pintar, y de nuevo al cambiar de tamaño o cargar la fuente.
  useLayoutEffect(() => {
    const tablist = tablistRef.current
    if (!tablist) return
    let alive = true
    const measure = () => {
      if (!alive) return
      const box = tablist.getBoundingClientRect()
      const ratio = box.width / (tablist.offsetWidth || 1)
      const scale = Math.abs(ratio - 1) < 0.01 ? 1 : ratio
      listSize.current = { width: box.width / scale, height: box.height / scale }
      rects.current = tabRefs.current.slice(0, count).map(tab => {
        const r = tab?.getBoundingClientRect()
        return r
          ? { left: (r.left - box.left) / scale, width: r.width / scale, top: (r.top - box.top) / scale, height: r.height / scale }
          : { left: 0, width: 0, top: 0, height: 0 }
      })
      if (indicatorRef.current) radius.current = Number.parseFloat(getComputedStyle(indicatorRef.current).borderTopLeftRadius) || 0
      heights.current = panelRefs.current.slice(0, count).map(panel => panel?.offsetHeight ?? 0)
      paint(progress.get())
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(tablist)
    for (const panel of panelRefs.current.slice(0, count)) if (panel) observer.observe(panel)
    document.fonts.ready.then(measure).catch(() => undefined)
    return () => {
      alive = false
      observer.disconnect()
    }
  }, [count, paint, progress])

  useEffect(() => {
    const unsubscribe = progress.on("change", paint)
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const sync = () => {
      reducedMotion.current = query.matches
    }
    sync()
    query.addEventListener("change", sync)
    return () => {
      unsubscribe()
      query.removeEventListener("change", sync)
      anim.current?.stop()
    }
  }, [paint, progress])

  // Desvanecido del costado con más pestañas (teléfono) y la elegida siempre a la vista.
  const syncFade = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    el.style.setProperty("--fade-l", el.scrollLeft > 1 ? "1.5rem" : "0px")
    el.style.setProperty("--fade-r", el.scrollLeft + el.clientWidth < el.scrollWidth - 1 ? "1.5rem" : "0px")
  }, [])
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    syncFade()
    const observer = new ResizeObserver(syncFade)
    observer.observe(el)
    return () => observer.disconnect()
  }, [syncFade])
  useEffect(() => {
    const el = scrollerRef.current
    const tab = tabRefs.current[selected]
    if (!el || !tab || el.scrollWidth <= el.clientWidth) return
    const pad = 24
    const left = tab.offsetLeft - pad
    const right = tab.offsetLeft + tab.offsetWidth + pad - el.clientWidth
    const next = el.scrollLeft > left ? left : el.scrollLeft < right ? right : el.scrollLeft
    el.scrollTo({ left: next, behavior: reducedMotion.current ? "auto" : "smooth" })
  }, [selected])

  /** Lleva la posición a una pestaña. `velocity` en pestañas por segundo. */
  const settle = useCallback(
    (index: number, opts: { instant?: boolean; velocity?: number } = {}) => {
      target.current = index
      anim.current?.stop()
      anim.current = null
      if (opts.instant) {
        progress.jump(index)
        return
      }
      anim.current = reducedMotion.current
        ? animate(progress, index, { duration: durations.fast, ease: easings.out })
        : animate(progress, index, { ...springs.swipe, velocity: opts.velocity ?? 0 })
    },
    [progress],
  )

  const select = useCallback(
    (index: number, opts?: { instant?: boolean; velocity?: number }) => {
      const { count: n, items: list, selected: current } = latest.current
      const next = clamp(index, 0, n - 1)
      settle(next, opts)
      if (next !== current) {
        setUncontrolled(next)
        latest.current.onChange?.(list[next].id)
      }
    },
    [settle],
  )

  // El valor controlado cambió desde afuera (la URL): seguirlo.
  useEffect(() => {
    if (selected !== target.current && !drag.current) settle(selected)
  }, [selected, settle])

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const keys: Record<string, number> = { ArrowRight: (i + 1) % count, ArrowLeft: (i - 1 + count) % count, Home: 0, End: count - 1 }
    const next = keys[e.key]
    if (next === undefined) return
    e.preventDefault()
    tabRefs.current[next]?.focus()
    // Una tecla sostenida repite más rápido de lo que se asienta el resorte: saltar.
    select(next, { instant: e.repeat })
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (count < 2 || e.pointerType === "mouse" || startsOnOwnGesture(e.target, e.currentTarget)) return
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startProgress: progress.get(),
      axis: null,
      width: e.currentTarget.clientWidth || 1,
      samples: [{ x: e.clientX, t: e.timeStamp }],
    }
  }

  const lockAxis = (current: Drag, e: PointerEvent<HTMLDivElement>) => {
    const dx = e.clientX - current.startX
    const dy = e.clientY - current.startY
    if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK) return
    // Con empate gana el vertical: casi siempre se quiere hacer scroll.
    current.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y"
    if (current.axis === "x") {
      anim.current?.stop()
      current.startProgress = progress.get()
      current.startX = e.clientX
      current.samples = [{ x: e.clientX, t: e.timeStamp }]
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.dataset.dragging = ""
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || current.pointerId !== e.pointerId) return
    if (current.axis === null) lockAxis(current, e)
    if (current.axis !== "x") return
    current.samples.push({ x: e.clientX, t: e.timeStamp })
    while (current.samples.length > 2 && e.timeStamp - current.samples[0].t > VELOCITY_WINDOW) current.samples.shift()
    progress.set(rubberBand(current.startProgress - (e.clientX - current.startX) / current.width, count - 1))
  }

  const endDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const current = drag.current
    if (!current || current.pointerId !== e.pointerId) return
    drag.current = null
    delete e.currentTarget.dataset.dragging
    if (current.axis !== "x") return
    // Tragarse el click que pueda mandar este soltar; un gesto táctil no manda ninguno, así que se limpia solo.
    if (!cancelled) {
      suppressClick.current = true
      window.setTimeout(() => {
        suppressClick.current = false
      }, 0)
    }
    const first = current.samples[0]
    const vx = (e.clientX - first.x) / Math.max(e.timeStamp - first.t, 1)
    const p = progress.get()
    let next = Math.round(p)
    if (!cancelled && Math.abs(vx) > SWIPE_VELOCITY) next = vx < 0 ? Math.floor(p) + 1 : Math.ceil(p) - 1
    // El resorte arranca a la velocidad del dedo: el traspaso no se nota.
    select(next, { velocity: (-vx * 1000) / current.width })
  }

  const tabId = (i: number) => `${baseId}-tab-${i}`
  const panelId = (i: number) => `${baseId}-panel-${i}`

  const tabLabel = (item: SmoothTabItem) => {
    const Icon = item.icon
    return (
      <>
        {Icon && <Icon aria-hidden="true" className="size-4" />}
        <span className="whitespace-nowrap">{item.title}</span>
        {item.badge}
      </>
    )
  }
  const tabBox = "flex h-full shrink-0 items-center gap-1.5 px-3 text-sm font-medium"

  return (
    <div className={cn("flex min-w-0 flex-col gap-4", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div
          ref={scrollerRef}
          onScroll={syncFade}
          className="-mx-4 max-w-[calc(100%+2rem)] overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:max-w-full sm:px-0 [&::-webkit-scrollbar]:hidden"
          style={{
            maskImage:
              "linear-gradient(to right, transparent, black var(--fade-l, 0px), black calc(100% - var(--fade-r, 0px)), transparent)",
          }}
        >
          <div ref={tablistRef} data-tour="tabs" role="tablist" aria-label={label} className="relative flex h-11 w-max md:h-9 rounded-lg bg-muted p-[3px] text-muted-foreground">
            {/* Indicador: el "activo" de las pestañas de shadcn, que se desliza en lugar de saltar. */}
            <span
              ref={indicatorRef}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 rounded-md bg-background shadow-sm dark:bg-input/30 dark:ring-1 dark:ring-input"
              style={{ width: 0, height: 0 }}
            />
            {items.map((item, i) => {
              const isSelected = i === selected
              return (
                <button
                  key={item.id}
                  ref={el => {
                    tabRefs.current[i] = el
                  }}
                  id={tabId(i)}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={hasPanels ? panelId(i) : undefined}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => select(i)}
                  onKeyDown={e => handleKeyDown(e, i)}
                  className={cn(
                    tabBox,
                    "relative rounded-md text-foreground/60 outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:text-muted-foreground dark:hover:text-foreground",
                  )}
                >
                  {tabLabel(item)}
                </button>
              )
            })}
            {/* Los mismos rótulos en el color activo, recortados al indicador: exactos en todo el recorrido. */}
            <div
              ref={overlayRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex p-[3px] text-foreground"
              style={{ clipPath: "inset(0 100% 0 0)" }}
            >
              {items.map(item => (
                <span key={item.id} className={tabBox}>
                  {tabLabel(item)}
                </span>
              ))}
            </div>
          </div>
        </div>
        {aside}
      </div>

      {hasPanels && (
        // Visor: recorta en los dos ejes sin volverse contenedor de scroll (los sticky de adentro siguen
        // andando). El margen negativo con el padding de cada panel deja ver sombras y anillos de las tarjetas.
        <div
          ref={viewportRef}
          className="-m-3 touch-pan-y overflow-clip data-dragging:cursor-grabbing data-dragging:select-none"
          onClickCapture={e => {
            if (suppressClick.current) {
              suppressClick.current = false
              e.preventDefault()
              e.stopPropagation()
            }
          }}
          onLostPointerCapture={e => endDrag(e, false)}
          onPointerCancel={e => endDrag(e, true)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={e => endDrag(e, false)}
        >
          <div
            ref={trackRef}
            className="flex items-start will-change-transform"
            style={{ width: `${count * 100}%`, transform: `translate3d(${(-initial * 100) / count}%, 0, 0)` }}
          >
            {items.map((item, i) => (
              <div
                key={item.id}
                ref={el => {
                  panelRefs.current[i] = el
                }}
                id={panelId(i)}
                role="tabpanel"
                aria-labelledby={tabId(i)}
                inert={i !== selected}
                tabIndex={i === selected ? 0 : -1}
                className="min-w-0 p-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
                style={{ width: `${100 / count}%`, opacity: i === initial ? 1 : NEIGHBOUR_OPACITY }}
              >
                {item.content}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
