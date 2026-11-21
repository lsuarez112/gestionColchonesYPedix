/**
 * Riel horizontal de tarjetas con inercia: se arrastra con el mouse (o el dedo, nativo), sigue de largo
 * según la velocidad, se imanta a una tarjeta y rebota en los extremos. Flechas, contador y teclado
 * (← → Inicio Fin). Las tarjetas de los costados se inclinan un poco (animación ligada al scroll, sin JS).
 * Adaptado de KokonutUI "Carousel Cards" (MIT, @dorianbaffier): se quedó el riel; las tarjetas son las de
 * la app (se pasan como hijos) y se alinean al inicio en lugar de al centro, como una lista.
 */
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Children, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

const RAIL_CSS = `
@keyframes app-rail-tilt {
  0% { transform: perspective(1000px) translateZ(-60px) rotateY(-7deg); }
  35%, 65% { transform: none; }
  100% { transform: perspective(1000px) translateZ(-60px) rotateY(7deg); }
}
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference) {
    .app-rail-card { view-timeline: --app-rail inline; }
    .app-rail-tilt { animation: app-rail-tilt linear both; animation-timeline: --app-rail; }
  }
}
`

const STIFFNESS = 170
const DAMPING = 26 // ~2·√170: amortiguado crítico, no rebota en la tarjeta
const DECELERATION = 0.997 // la de UIScrollView, por ms
const DRAG_THRESHOLD = 4

const rubber = (overshoot: number, size: number) => Math.sign(overshoot) * (1 - 1 / ((Math.abs(overshoot) * 0.55) / size + 1)) * size
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

interface RailState {
  mode: "idle" | "pressing" | "dragging" | "spring"
  pointerId: number
  startX: number
  startPos: number
  pos: number
  vel: number
  target: number
  samples: { t: number; x: number }[]
  raf: number
  last: number
  suppressClick: boolean
  caught: boolean
}

const maxScroll = (scroller: HTMLElement) => scroller.scrollWidth - scroller.clientWidth

/** Cada tarjeta alineada al borde izquierdo del riel (respetando su margen interno, como scroll-padding). */
const snapPoints = (scroller: HTMLElement, track: HTMLUListElement) => {
  const max = maxScroll(scroller)
  const pad = Number.parseFloat(getComputedStyle(scroller).paddingLeft) || 0
  const origin = scroller.getBoundingClientRect().left - scroller.scrollLeft + pad
  // Sin el estirón del borde (transform del track), que movería las medidas.
  const shift = new DOMMatrixReadOnly(getComputedStyle(track).transform === "none" ? undefined : getComputedStyle(track).transform).m41
  return Array.from(track.children, child => clamp(child.getBoundingClientRect().left - shift - origin, 0, max))
}

const nearestIndex = (points: number[], pos: number) => {
  let best = 0
  for (let i = 1; i < points.length; i++) if (Math.abs(points[i] - pos) < Math.abs(points[best] - pos)) best = i
  return best
}

const releaseVelocity = (samples: RailState["samples"], now: number) => {
  const first = samples[0]
  const last = samples.at(-1) ?? first
  const dt = last.t - first.t
  if (dt <= 0 || now - last.t > 60) return 0
  return -(last.x - first.x) / dt
}

function useMomentumRail(scrollerRef: RefObject<HTMLElement | null>, trackRef: RefObject<HTMLUListElement | null>, onIndex: (index: number) => void) {
  const state = useRef<RailState>({
    mode: "idle", pointerId: -1, startX: 0, startPos: 0, pos: 0, vel: 0, target: 0, samples: [], raf: 0, last: 0, suppressClick: false, caught: false,
  })
  const onIndexRef = useRef(onIndex)
  onIndexRef.current = onIndex

  // Posición virtual: lo que entra en el rango scrollea nativo; lo que sobra es el estirón del borde.
  const apply = useCallback((pos: number) => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    if (!(scroller && track)) return
    const inRange = clamp(pos, 0, maxScroll(scroller))
    scroller.scrollLeft = inRange
    const over = pos - inRange
    track.style.transform = Math.abs(over) > 0.1 ? `translate3d(${(-rubber(over, scroller.clientWidth)).toFixed(2)}px,0,0)` : ""
  }, [scrollerRef, trackRef])

  const setFree = useCallback((free: boolean) => {
    if (scrollerRef.current) scrollerRef.current.dataset.free = String(free)
  }, [scrollerRef])

  const step = useCallback((now: number) => {
    const s = state.current
    const dt = Math.min((now - s.last) / 1000, 1 / 30)
    s.last = now
    const h = dt / 4
    for (let i = 0; i < 4; i++) {
      const accel = -STIFFNESS * (s.pos - s.target) - DAMPING * s.vel
      s.vel += accel * h
      s.pos += s.vel * h
    }
    if (Math.abs(s.pos - s.target) < 0.5 && Math.abs(s.vel) < 8) {
      s.pos = s.target
      s.vel = 0
      s.mode = "idle"
      apply(s.target)
      setFree(false)
      return
    }
    apply(s.pos)
    s.raf = requestAnimationFrame(step)
  }, [apply, setFree])

  const springTo = useCallback((target: number, velocity: number) => {
    const s = state.current
    const scroller = scrollerRef.current
    if (!scroller) return
    cancelAnimationFrame(s.raf)
    if (s.mode === "idle") s.pos = scroller.scrollLeft
    s.target = target
    s.vel = velocity
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      s.mode = "idle"
      s.pos = target
      apply(target)
      setFree(false)
      return
    }
    s.mode = "spring"
    setFree(true)
    s.last = performance.now()
    s.raf = requestAnimationFrame(step)
  }, [apply, scrollerRef, setFree, step])

  const goTo = useCallback((index: number) => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    if (!(scroller && track)) return
    const points = snapPoints(scroller, track)
    springTo(points[clamp(index, 0, points.length - 1)], state.current.mode === "spring" ? state.current.vel : 0)
  }, [scrollerRef, springTo, trackRef])

  const currentIndex = useCallback(() => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    if (!(scroller && track)) return 0
    const s = state.current
    return nearestIndex(snapPoints(scroller, track), s.mode === "spring" ? s.target : scroller.scrollLeft)
  }, [scrollerRef, trackRef])

  useEffect(() => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    if (!(scroller && track)) return
    const s = state.current
    let scrollRaf = 0

    const onScroll = () => {
      cancelAnimationFrame(scrollRaf)
      scrollRaf = requestAnimationFrame(() => onIndexRef.current(nearestIndex(snapPoints(scroller, track), scroller.scrollLeft)))
    }
    const suppressNextClick = () => {
      s.suppressClick = true
      setTimeout(() => { s.suppressClick = false }, 0)
    }
    // Solo el mouse: el dedo ya tiene el scroll nativo con imán (scroll-snap).
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return
      if ((e.target as Element).closest("button, input, textarea, select, [role=slider]")) return
      cancelAnimationFrame(s.raf)
      s.caught = s.mode === "spring"
      s.pos = s.caught ? s.pos : scroller.scrollLeft
      s.mode = "pressing"
      s.pointerId = e.pointerId
      s.startX = e.clientX
      s.startPos = s.pos
      s.samples = [{ t: e.timeStamp, x: e.clientX }]
    }
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== s.pointerId) return
      const dx = e.clientX - s.startX
      if (s.mode === "pressing" && Math.abs(dx) > DRAG_THRESHOLD) {
        s.mode = "dragging"
        scroller.setPointerCapture(e.pointerId)
        scroller.dataset.dragging = "true"
        setFree(true)
      }
      if (s.mode !== "dragging") return
      s.pos = s.startPos - dx
      apply(s.pos)
      s.samples.push({ t: e.timeStamp, x: e.clientX })
      while (s.samples.length > 2 && e.timeStamp - s.samples[0].t > 100) s.samples.shift()
    }
    const onRelease = (e: PointerEvent) => {
      if (e.pointerId !== s.pointerId) return
      s.pointerId = -1
      if (s.mode !== "dragging") {
        if (s.caught) {
          suppressNextClick()
          const points = snapPoints(scroller, track)
          springTo(points[nearestIndex(points, s.pos)], 0)
          return
        }
        s.mode = "idle"
        setFree(false)
        return
      }
      scroller.dataset.dragging = "false"
      suppressNextClick()
      const v = releaseVelocity(s.samples, e.timeStamp)
      const projected = s.pos + (v * DECELERATION) / (1 - DECELERATION)
      const points = snapPoints(scroller, track)
      springTo(points[nearestIndex(points, projected)], v * 1000)
    }
    // Un arrastre que termina sobre una tarjeta no sigue su enlace.
    const onClickCapture = (e: MouseEvent) => {
      if (s.suppressClick) {
        e.preventDefault()
        e.stopPropagation()
        s.suppressClick = false
      }
    }
    const onNativeInput = () => {
      if (s.mode !== "spring") return
      cancelAnimationFrame(s.raf)
      s.mode = "idle"
      apply(clamp(s.pos, 0, maxScroll(scroller)))
      setFree(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target !== scroller) return
      const index = nearestIndex(snapPoints(scroller, track), s.mode === "spring" ? s.target : scroller.scrollLeft)
      const moves: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: track.children.length - 1 }
      if (!(e.key in moves)) return
      e.preventDefault()
      goTo(moves[e.key])
    }

    scroller.addEventListener("keydown", onKeyDown)
    scroller.addEventListener("scroll", onScroll, { passive: true })
    scroller.addEventListener("pointerdown", onPointerDown)
    scroller.addEventListener("pointermove", onPointerMove)
    scroller.addEventListener("pointerup", onRelease)
    scroller.addEventListener("pointercancel", onRelease)
    scroller.addEventListener("lostpointercapture", onRelease)
    scroller.addEventListener("click", onClickCapture, true)
    scroller.addEventListener("wheel", onNativeInput, { passive: true })
    scroller.addEventListener("touchstart", onNativeInput, { passive: true })
    return () => {
      cancelAnimationFrame(scrollRaf)
      cancelAnimationFrame(s.raf)
      scroller.removeEventListener("keydown", onKeyDown)
      scroller.removeEventListener("scroll", onScroll)
      scroller.removeEventListener("pointerdown", onPointerDown)
      scroller.removeEventListener("pointermove", onPointerMove)
      scroller.removeEventListener("pointerup", onRelease)
      scroller.removeEventListener("pointercancel", onRelease)
      scroller.removeEventListener("lostpointercapture", onRelease)
      scroller.removeEventListener("click", onClickCapture, true)
      scroller.removeEventListener("wheel", onNativeInput)
      scroller.removeEventListener("touchstart", onNativeInput)
    }
  }, [apply, goTo, scrollerRef, setFree, springTo, trackRef])

  return { goTo, currentIndex }
}

const ARROW_CLASS =
  "grid size-8 place-items-center rounded-full bg-panel text-foreground ring-1 ring-foreground/10 transition-[background-color,opacity] duration-150 hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-panel"

export interface CardRailProps {
  /** Nombre accesible del carrusel. */
  label: string
  children: ReactNode
  /** Textos de las flechas y del contador. */
  previousLabel?: string
  nextLabel?: string
  /** Ancho de cada tarjeta (CSS). */
  cardWidth?: string
  className?: string
}

export function CardRail({ label, children, previousLabel = "Anterior", nextLabel = "Siguiente", cardWidth = "min(20rem, 82vw)", className }: CardRailProps) {
  const scrollerRef = useRef<HTMLElement>(null)
  const trackRef = useRef<HTMLUListElement>(null)
  const [active, setActive] = useState(0)
  const { goTo, currentIndex } = useMomentumRail(scrollerRef, trackRef, setActive)
  const items = Children.toArray(children)
  const two = (n: number) => String(n).padStart(2, "0")

  return (
    <section aria-label={label} aria-roledescription="carrusel" className={cn("flex min-w-0 flex-col gap-2", className)}>
      <div className="flex items-center justify-end gap-2">
        <span aria-live="polite" className="mr-1 text-xs text-muted-foreground tabular-nums">
          {two(active + 1)}
          <span aria-hidden="true"> / </span>
          <span className="sr-only"> de </span>
          {two(items.length)}
        </span>
        <button type="button" aria-label={previousLabel} aria-disabled={active === 0} className={ARROW_CLASS} onClick={() => goTo(currentIndex() - 1)}>
          <ChevronLeft aria-hidden="true" className="size-4" />
        </button>
        <button type="button" aria-label={nextLabel} aria-disabled={active === items.length - 1} className={ARROW_CLASS} onClick={() => goTo(currentIndex() + 1)}>
          <ChevronRight aria-hidden="true" className="size-4" />
        </button>
      </div>

      {/* Margen negativo y padding: las sombras y anillos de las tarjetas no se recortan en los bordes. */}
      <section
        ref={scrollerRef}
        tabIndex={0}
        aria-label={label}
        className="-mx-4 snap-x snap-mandatory scroll-px-4 overflow-x-auto overscroll-x-contain px-4 py-3 outline-none [scrollbar-width:none] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset data-[dragging=true]:cursor-grabbing data-[free=true]:snap-none sm:mx-0 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden [@media(pointer:fine)]:cursor-grab [@media(pointer:fine)]:select-none"
      >
        <ul ref={trackRef} className="relative flex w-max gap-4 px-px">
          {items.map((child, i) => (
            <li key={i} className="app-rail-card flex shrink-0 snap-start" style={{ width: cardWidth }} aria-roledescription="tarjeta" aria-label={`${i + 1} de ${items.length}`}>
              <div className="app-rail-tilt flex w-full">{child}</div>
            </li>
          ))}
        </ul>
      </section>
      <style href="app-carousel-cards" precedence="default">{RAIL_CSS}</style>
    </section>
  )
}
