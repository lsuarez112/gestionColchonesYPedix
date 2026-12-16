import { ImageIcon } from "lucide-react"
import { photoUrl } from "@/lib/photos"
import { cn } from "@/lib/utils"

/** Foto de un artículo, o un recuadro con un ícono si no tiene. El tamaño lo pone `className`. */
export function ProductPhoto({ id, alt = "", className }: { id?: string; alt?: string; className?: string }) {
  return id ? (
    <img src={photoUrl(id)} alt={alt} loading="lazy" decoding="async" className={cn("bg-muted object-cover", className)} />
  ) : (
    <span className={cn("grid place-items-center bg-muted/60 text-muted-foreground/60", className)}><ImageIcon className="size-1/4 max-h-10" aria-hidden="true" /></span>
  )
}
