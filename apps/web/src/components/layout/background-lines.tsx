import BackgroundPaths from "@/components/kokonutui/background-paths"

/**
 * Fondo de líneas de KokonutUI, fijo detrás de toda la app: no se mueve con el scroll y no
 * recibe el puntero. Va tenue a propósito (token --background-lines). Se dibuja al entrar y queda quieto:
 * en movimiento ocupaba el procesador todo el tiempo, también con la app sin usar.
 */
export function BackgroundLines() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10">
      <BackgroundPaths
        className="absolute inset-0 min-h-0 bg-transparent text-background-lines dark:bg-transparent dark:text-background-lines"
        count={36}
        spread={0.9}
        angle={-10}
        speed={0}
        interactive={false}
      >
        {null}
      </BackgroundPaths>
    </div>
  )
}
