/**
 * Menú que crece desde su propio botón: el recorte parte del rectángulo del disparador y se estira con
 * un resorte hasta el panel, y al cerrar vuelve a él.
 * Adaptado de KokonutUI "Account Menu / Profile Dropdown" (MIT, @dorianbaffier) a los tokens de la app:
 * - Abre hacia arriba o hacia abajo y se alinea a la izquierda o a la derecha (`side`, `align`).
 * - El panel repite el disparador en la esquina donde está (la "fila ancla"), así el botón no salta.
 * - Las piezas (ítem, separador, elección, mantener para confirmar) se arman afuera: la cuenta en el
 *   menú lateral y las herramientas rápidas en la barra superior usan el mismo morph.
 * - Teclado: flechas arriba/abajo entre filas, izquierda/derecha dentro de una elección, Esc o Tab cierra.
 */
import { animate, m, useMotionValue, useReducedMotion, useTransform } from "motion/react"
import {
  createContext,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { Link } from "react-router"
import { durations, easings, springs } from "@/lib/motion"
import { cn } from "@/lib/utils"

type Phase = "closed" | "open" | "closing"
type Via = "pointer" | "keyboard"

// Radio del panel: el de las tarjetas (rounded-xl).
const RADIUS = 14
const NAV_KEYS = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"])

const ITEM_CLASS =
  "flex w-full cursor-default items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-foreground/85 outline-none transition-colors duration-100 focus:bg-accent focus:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0"

/** Un click que dispara Enter o Espacio no trae detalle de puntero. */
const viaOf = (event: MouseEvent): Via => (event.detail === 0 ? "keyboard" : "pointer")

const menuItems = (root: HTMLElement | null) => (root ? Array.from(root.querySelectorAll<HTMLElement>("[data-menu-item]")) : [])

/** Adónde mueven el foco las flechas: las filas arriba y abajo, las opciones de una fila a los costados. */
function nextTarget(items: HTMLElement[], active: Element | null, key: string): HTMLElement | undefined {
  if (key === "Home") return items[0]
  if (key === "End") return items.at(-1)
  const current = items.find(item => item === active)
  if (!current) return key === "ArrowUp" ? items.at(-1) : items[0]
  if (key === "ArrowLeft" || key === "ArrowRight") {
    const row = items.filter(item => item.dataset.row === current.dataset.row)
    if (row.length < 2) return undefined
    return row[(row.indexOf(current) + (key === "ArrowRight" ? 1 : -1) + row.length) % row.length]
  }
  const rows = [...new Set(items.map(item => item.dataset.row))]
  const next = rows[(rows.indexOf(current.dataset.row) + (key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]
  const candidates = items.filter(item => item.dataset.row === next)
  return candidates.find(item => item.getAttribute("aria-checked") === "true") ?? candidates[0]
}

const MenuContext = createContext<{ close: (via: Via) => void } | null>(null)
const useMenu = () => {
  const ctx = useContext(MenuContext)
  if (!ctx) throw new Error("Las piezas del menú van dentro de <ProfileDropdown>")
  return ctx
}

interface ProfileDropdownProps {
  /** Nombre accesible del menú. */
  label: string
  /** Contenido del botón que abre. */
  trigger: ReactNode
  /** Para un disparador solo con icono. */
  triggerLabel?: string
  /** Clases del disparador; también las toma la fila ancla para calzar justo encima. */
  triggerClassName?: string
  /** Lo que muestra el panel donde está el disparador. Por defecto, el mismo contenido. */
  anchor?: ReactNode
  /** Clases de la fila ancla, si no son las del disparador (p. ej. el lateral colapsado achica el botón). */
  anchorClassName?: string
  /** Hacia dónde crece. */
  side?: "top" | "bottom"
  /** Esquina fija. */
  align?: "start" | "end"
  /** Ancho mínimo del panel; si el disparador es más ancho, toma el suyo. */
  width?: number
  children: ReactNode
  className?: string
}

export function ProfileDropdown({
  label,
  trigger,
  triggerLabel,
  triggerClassName,
  anchor,
  anchorClassName,
  side = "bottom",
  align = "end",
  width = 272,
  children,
  className,
}: ProfileDropdownProps) {
  const uid = useId()
  const reduced = useReducedMotion() === true
  const [phase, setPhase] = useState<Phase>("closed")
  const [instant, setInstant] = useState(false)
  const [openSeq, setOpenSeq] = useState(0)
  const [panelWidth, setPanelWidth] = useState(width)

  const wrapperRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const phaseRef = useRef<Phase>("closed")
  phaseRef.current = phase
  const openIntent = useRef<{ focus: "first" | "last" | "menu"; resume: boolean }>({ focus: "menu", resume: false })
  const closeSeq = useRef(0)
  const targetH = useRef(0)

  // La caja visible del panel. Borde, fondo y contenido se recortan a ella: el menú sale del rectángulo
  // del disparador sin trabajo de layout por cuadro.
  const w = useMotionValue(0)
  const h = useMotionValue(0)
  const bodyOpacity = useMotionValue(1)
  const clip = (inset: number) => ([cw, ch]: number[]) => {
    const vertical = `calc(100% - ${ch}px + ${inset}px)`
    const horizontal = `calc(100% - ${cw}px + ${inset}px)`
    const [top, bottom] = side === "top" ? [vertical, `${inset}px`] : [`${inset}px`, vertical]
    const [left, right] = align === "end" ? [horizontal, `${inset}px`] : [`${inset}px`, horizontal]
    return `inset(${top} ${right} ${bottom} ${left} round ${RADIUS - inset}px)`
  }
  const outerClip = useTransform([w, h], clip(0))
  const innerClip = useTransform([w, h], clip(1))

  const open = phase === "open"
  const menuId = `${uid}-menu`

  const openMenu = (via: Via, focus: "first" | "last" | "menu") => {
    if (phaseRef.current === "open") return
    openIntent.current = { focus, resume: phaseRef.current === "closing" }
    closeSeq.current += 1
    setPanelWidth(Math.max(width, triggerRef.current?.offsetWidth ?? 0))
    setInstant(via === "keyboard" || reduced)
    setPhase("open")
    setOpenSeq(seq => seq + 1)
  }

  const closeMenu = (via: Via, returnFocus = true) => {
    if (phaseRef.current !== "open") return
    const button = triggerRef.current
    if (returnFocus) button?.focus({ preventScroll: true })
    if (via === "keyboard" || reduced || !button) {
      setInstant(true)
      setPhase("closed")
      return
    }
    setInstant(false)
    setPhase("closing")
    const seq = ++closeSeq.current
    animate(bodyOpacity, 0, { duration: 0.12, ease: easings.out })
    animate(w, button.offsetWidth, springs.soft)
    animate(h, button.offsetHeight, springs.soft).then(() => {
      if (closeSeq.current === seq) setPhase("closed")
    })
  }

  // Al abrir: el recorte arranca con el tamaño del disparador y se estira hasta el panel.
  // Con teclado (o movimiento reducido) va directo al final.
  // biome-ignore lint/correctness/useExhaustiveDependencies: una vez por apertura
  useLayoutEffect(() => {
    const button = triggerRef.current
    const content = contentRef.current
    if (openSeq === 0 || phaseRef.current !== "open" || !button || !content) return
    targetH.current = content.offsetHeight
    if (instant) {
      w.jump(panelWidth)
      h.jump(targetH.current)
      bodyOpacity.jump(1)
    } else {
      if (!openIntent.current.resume) {
        w.jump(button.offsetWidth)
        h.jump(button.offsetHeight)
        bodyOpacity.jump(0)
      }
      animate(w, panelWidth, springs.soft)
      animate(h, targetH.current, springs.soft)
      animate(bodyOpacity, 1, { duration: durations.base, delay: 0.05, ease: easings.out })
    }
    const list = menuItems(content)
    const targets = { first: list[0], last: list.at(-1), menu: content.querySelector<HTMLElement>("[role=menu]") }
    targets[openIntent.current.focus]?.focus({ preventScroll: true })
  }, [openSeq])

  // Si el contenido cambia de alto con el menú abierto, el recorte lo acompaña.
  useEffect(() => {
    if (phase !== "open") return
    const content = contentRef.current
    if (!content) return
    const observer = new ResizeObserver(() => {
      const next = content.offsetHeight
      if (phaseRef.current !== "open" || Math.abs(next - targetH.current) < 0.5) return
      targetH.current = next
      animate(h, next, reduced ? { duration: 0 } : springs.soft)
    })
    observer.observe(content)
    return () => observer.disconnect()
  }, [phase, h, reduced])

  // Tocar afuera cierra, con el morph.
  // biome-ignore lint/correctness/useExhaustiveDependencies: closeMenu lee refs
  useEffect(() => {
    if (phase !== "open") return
    const onDown = (event: globalThis.PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) closeMenu("pointer", false)
    }
    document.addEventListener("pointerdown", onDown, true)
    return () => document.removeEventListener("pointerdown", onDown, true)
  }, [phase])

  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault()
      closeMenu("keyboard")
      return
    }
    if (!NAV_KEYS.has(event.key)) return
    event.preventDefault()
    nextTarget(menuItems(contentRef.current), document.activeElement, event.key)?.focus({ preventScroll: true })
  }

  // Pasar el mouse por un ítem lo enfoca: puntero y teclado comparten el mismo resaltado.
  const onPanelPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return
    const item = (event.target as HTMLElement).closest<HTMLElement>("[data-menu-item]")
    if (item && document.activeElement !== item) item.focus({ preventScroll: true })
  }

  const anchorRow = (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      onClick={event => closeMenu(viaOf(event))}
      className={cn(anchorClassName ?? triggerClassName, "w-full shrink-0 bg-transparent hover:bg-transparent")}
    >
      {anchor ?? trigger}
    </button>
  )

  return (
    <MenuContext.Provider value={{ close: via => closeMenu(via) }}>
      <div ref={wrapperRef} className={cn("relative isolate", phase !== "closed" && "z-50", className)}>
        <button
          ref={triggerRef}
          type="button"
          aria-label={triggerLabel}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          className={triggerClassName}
          onClick={event => {
            const via = viaOf(event)
            openMenu(via, via === "keyboard" ? (side === "top" ? "last" : "first") : "menu")
          }}
          onKeyDown={event => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault()
              openMenu("keyboard", event.key === "ArrowDown" ? "first" : "last")
            }
          }}
        >
          {trigger}
        </button>

        {phase !== "closed" && (
          <div
            className={cn("pointer-events-none absolute z-10", side === "top" ? "bottom-0" : "top-0", align === "end" ? "right-0" : "left-0")}
            style={{ width: panelWidth }}
          >
            {/* Superficie: anillo (capa de atrás) y fondo (1 px adentro); la sombra sigue la forma recortada. */}
            <div
              aria-hidden="true"
              className="absolute inset-0 [filter:drop-shadow(0_12px_24px_oklch(0_0_0/0.10))_drop-shadow(0_2px_4px_oklch(0_0_0/0.05))] dark:[filter:drop-shadow(0_12px_28px_oklch(0_0_0/0.5))]"
            >
              <m.div className="absolute inset-0 bg-foreground/10" style={{ clipPath: outerClip }} />
              <m.div className="absolute inset-0 bg-popover" style={{ clipPath: innerClip }} />
            </div>
            <m.div
              ref={contentRef}
              className={cn("relative flex text-popover-foreground", side === "top" ? "flex-col-reverse" : "flex-col", open && "pointer-events-auto")}
              style={{ clipPath: innerClip }}
              onKeyDown={onPanelKeyDown}
              onPointerMove={onPanelPointerMove}
            >
              {anchorRow}
              <m.div id={menuId} role="menu" aria-label={label} tabIndex={-1} className="p-1.5 outline-none" style={{ opacity: bodyOpacity }}>
                {children}
              </m.div>
            </m.div>
          </div>
        )}
      </div>
    </MenuContext.Provider>
  )
}

interface ItemProps {
  icon?: ReactNode
  label: string
  /** Texto suave a la derecha (un atajo, un estado). */
  value?: string
  /** Navegación interna: el ítem es un enlace. */
  to?: string
  onSelect?: () => void
}

/** Fila del menú: enlace si lleva `to`, botón si no. Al elegirla, el menú se cierra. */
export function ProfileDropdownItem({ icon, label, value, to, onSelect }: ItemProps) {
  const { close } = useMenu()
  const row = useId()
  const inner = (
    <>
      {icon && <span className="text-muted-foreground">{icon}</span>}
      <span className="flex-1">{label}</span>
      {value && <span className="text-xs text-muted-foreground">{value}</span>}
    </>
  )
  const common = {
    className: ITEM_CLASS,
    "data-menu-item": "",
    "data-row": row,
    role: "menuitem",
    tabIndex: -1,
    onClick: (event: MouseEvent) => {
      onSelect?.()
      close(viaOf(event))
    },
  } as const
  return to ? (
    <Link to={to} {...common}>
      {inner}
    </Link>
  ) : (
    <button type="button" {...common}>
      {inner}
    </button>
  )
}

export function ProfileDropdownSeparator() {
  return <hr className="mx-2.5 my-1.5 h-px border-0 bg-border" />
}

/** Título chico de un grupo de filas. */
export function ProfileDropdownLabel({ children }: { children: ReactNode }) {
  return <p className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">{children}</p>
}

interface ChoiceProps<T extends string> {
  label: string
  value: T
  options: { value: T; label: string; icon: ReactNode }[]
  onChange: (value: T) => void
}

/** Elección corta con iconos (p. ej. el tema): el indicador se desliza a la opción elegida. */
export function ProfileDropdownChoice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  const row = useId()
  const index = Math.max(options.findIndex(o => o.value === value), 0)
  return (
    <fieldset aria-label={label} className="m-0 flex min-w-0 items-center justify-between border-0 py-1 pr-1 pl-2.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="relative flex rounded-lg bg-muted p-0.5">
        <span
          aria-hidden="true"
          className="absolute top-0.5 left-0.5 h-7 w-9 rounded-md bg-background shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none dark:bg-input/40"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
        {options.map(option => {
          const checked = option.value === value
          return (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={checked}
              aria-label={option.label}
              title={option.label}
              tabIndex={-1}
              data-menu-item=""
              data-row={row}
              onClick={() => onChange(option.value)}
              className="relative grid h-7 w-9 place-items-center rounded-md text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-checked:text-foreground [&_svg]:size-3.5"
            >
              {option.icon}
            </button>
          )
        })}
      </span>
    </fieldset>
  )
}

interface HoldProps {
  icon: ReactNode
  label: string
  /** "Mantené" y "Seguí apretando": el pie de la fila mientras no se completa. */
  hint: string
  retryHint: string
  /** Para lectores de pantalla: cómo se confirma. */
  srHint: string
  duration?: number
  onComplete: () => void
}

/** Acción que se confirma manteniendo apretado (cerrar sesión): no se dispara por un toque suelto. */
export function ProfileDropdownHoldItem({ icon, label, hint, retryHint, srHint, duration = 1200, onComplete }: HoldProps) {
  const { close } = useMenu()
  const row = useId()
  const [holding, setHolding] = useState(false)
  const [done, setDone] = useState(false)
  const [nudge, setNudge] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const nudgeTimer = useRef<number | undefined>(undefined)

  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      window.clearTimeout(nudgeTimer.current)
    },
    [],
  )

  const start = (via: Via) => {
    if (timer.current !== undefined || done) return
    window.clearTimeout(nudgeTimer.current)
    setNudge(false)
    setHolding(true)
    timer.current = window.setTimeout(() => {
      timer.current = undefined
      setHolding(false)
      setDone(true)
      onComplete()
      close(via)
    }, duration)
  }

  const cancel = () => {
    if (timer.current === undefined) return
    window.clearTimeout(timer.current)
    timer.current = undefined
    setHolding(false)
    setNudge(true)
    nudgeTimer.current = window.setTimeout(() => setNudge(false), 1400)
  }

  const content = (
    <>
      {icon}
      <span className="flex-1">{label}</span>
      <span className="text-xs opacity-70">{nudge ? retryHint : hint}</span>
    </>
  )

  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      data-menu-item=""
      data-row={row}
      className={cn(ITEM_CLASS, "relative touch-none select-none text-delete-ink focus:bg-delete-soft focus:text-delete-ink")}
      onBlur={cancel}
      onClick={event => event.preventDefault()}
      onContextMenu={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          if (!event.repeat) start("keyboard")
        }
      }}
      onKeyUp={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          cancel()
        }
      }}
      onPointerCancel={cancel}
      onPointerDown={event => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        start("pointer")
      }}
      onPointerUp={cancel}
    >
      {content}
      <span className="sr-only">, {srHint}</span>
      {/* El relleno: una copia invertida de la fila que se descubre de izquierda a derecha. */}
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center gap-2.5 rounded-lg bg-delete px-2.5 text-delete-foreground"
        style={{
          clipPath: holding || done ? "inset(0 0 0 0 round 8px)" : "inset(0 100% 0 0 round 8px)",
          transition: holding ? `clip-path ${duration}ms linear` : "clip-path 240ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {content}
      </span>
    </button>
  )
}
