import { useState } from "react"
import { ImageIcon } from "lucide-react"
import { photoUrl } from "@/lib/photos"
import { cn } from "@/lib/utils"

/**
 * Foto de un artículo, o un recuadro con un ícono si no tiene o no se pudo leer. El lugar lo reserva `className`
 * (siempre 4:3, como las fotos). `eager`: en una modal, se pide enseguida y late hasta que llega. `large`: la foto
 * entera; sin eso va la chica, que alcanza para listas y tarjetas.
 */
export function ProductPhoto({ id, alt = "", eager, large, className }: { id?: string; alt?: string; eager?: boolean; large?: boolean; className?: string }) {
  const [done, setDone] = useState<{ id: string; ok: boolean }>()
  const state = done?.id === id ? done : undefined
  return id && state?.ok !== false ? (
    // `key`: al cambiar de foto no queda la anterior a la vista mientras llega la nueva.
    <img
      key={id}
      src={photoUrl(id, large)}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onLoad={() => setDone({ id, ok: true })}
      onError={() => setDone({ id, ok: false })}
      className={cn("bg-muted object-cover", eager && !state && "animate-pulse", className)}
    />
  ) : (
    <span className={cn("grid place-items-center bg-muted/60 text-muted-foreground/60", className)}><ImageIcon className="size-1/4 max-h-10" aria-hidden="true" /></span>
  )
}
