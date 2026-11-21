// Única fuente de springs, duraciones y easings: ningún componente define los suyos.
// El feedback de una acción se ve en menos de ~300 ms. Solo se anima transform, opacity y filter.
import type { Transition, Variants } from "motion/react"

export const durations = { fast: 0.15, base: 0.2, slow: 0.3 } as const

export const easings = {
  out: [0.22, 1, 0.36, 1],
  inOut: [0.65, 0, 0.35, 1],
} as const

export const springs = {
  /** Cambios de estado chicos: iconos, chips, toggles. */
  soft: { type: "spring", duration: 0.3, bounce: 0 },
  /** Paneles y listas que se reacomodan (layout). */
  layout: { type: "spring", duration: 0.35, bounce: 0.1 },
  /** Dibujos que se abren o levantan al pasar el mouse (estado vacío). */
  morph: { type: "spring", stiffness: 380, damping: 34 },
  /** Pestañas que se arrastran: firme, apenas un rebote tras un gesto rápido. */
  swipe: { type: "spring", stiffness: 420, damping: 38 },
} satisfies Record<string, Transition>

/** Entrada de cada página al navegar. */
export const pageEnter: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: { duration: durations.base, ease: easings.out } },
}

/** Lista con entrada escalonada (tarjetas, colas). Usar con `listItem` en los hijos. */
export const staggerList: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.04 } },
}
export const listItem: Variants = {
  hidden: { opacity: 0, y: 4 },
  visible: { opacity: 1, y: 0, transition: { duration: durations.base, ease: easings.out } },
}

/** Cambio de icono por una acción: crossfade + escala + blur, con sombra leve durante la transición. */
export const iconSwap = {
  initial: { opacity: 0, scale: 0.6, filter: "blur(4px) drop-shadow(0 2px 6px oklch(0 0 0 / 0.3))" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px) drop-shadow(0 0 0 oklch(0 0 0 / 0))" },
  exit: { opacity: 0, scale: 0.6, filter: "blur(4px) drop-shadow(0 2px 6px oklch(0 0 0 / 0.3))" },
  transition: springs.soft,
}

/** Texto que aparece con un leve desenfoque (estado vacío). Usar con `revealGroup` en el padre. */
export const revealGroup: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05, delayChildren: 0.1 } },
}
export const reveal: Variants = {
  hidden: { opacity: 0, y: 6, filter: "blur(2px)" },
  visible: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: durations.slow, ease: easings.out } },
}
