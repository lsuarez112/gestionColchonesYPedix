import { useMemo } from "react"
import { code128, drawingSVG, qrcode } from "bwip-js/browser"
import { cn } from "@/lib/utils"

/** QR (con los enlaces de `lib/codes`) o código de barras Code 128 (con el SKU). Siempre negro sobre blanco. */
export function CodeImage({ type, value, label, className }: { type: "qr" | "barcode"; value: string; label: string; className?: string }) {
  const svg = useMemo(
    () => (type === "qr"
      ? qrcode({ bcid: "qrcode", text: value }, drawingSVG())
      : code128({ bcid: "code128", text: value, height: 10 }, drawingSVG())),
    [type, value],
  )
  return (
    <span
      role="img"
      aria-label={label}
      className={cn("block bg-white text-black [&>svg]:size-full", className)}
      // SVG generado acá por bwip-js: solo trazos, nunca texto del usuario.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
