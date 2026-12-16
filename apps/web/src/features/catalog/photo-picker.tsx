// Fotos de un artículo en su formulario: se eligen o se sacan acá y se suben recién al guardar.
import { useEffect, useRef, useState } from "react"
import { ImagePlus, LoaderCircle, Star, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { fill } from "@/lib/format"
import { MAX_PHOTOS, photoUrl, shrinkPhoto } from "@/lib/photos"
import copy from "./copy.json"

const t = copy.photos

/** `blob`: todavía no se subió. */
export type PhotoDraft = { url: string; id?: string; blob?: Blob }

export const photoDrafts = (ids: string[] = []): PhotoDraft[] => ids.map(id => ({ id, url: photoUrl(id) }))

export function PhotoPicker({ photos, onChange, disabled }: {
  photos: PhotoDraft[]
  onChange: (change: (photos: PhotoDraft[]) => PhotoDraft[]) => void
  disabled?: boolean
}) {
  const [reading, setReading] = useState(false)
  const [error, setError] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const urls = useRef<string[]>([])
  useEffect(() => () => {
    for (const url of urls.current) URL.revokeObjectURL(url)
    urls.current = []
  }, [])

  const add = async (files: File[]) => {
    const free = MAX_PHOTOS - photos.length
    setReading(true)
    setError(files.length > free ? t.tooMany : "")
    const results = await Promise.allSettled(files.slice(0, free).map(shrinkPhoto))
    const added = results.flatMap(r => (r.status === "fulfilled" ? [{ blob: r.value, url: URL.createObjectURL(r.value) }] : []))
    urls.current.push(...added.map(p => p.url))
    if (added.length < results.length) setError(t.unreadable)
    onChange(now => [...now, ...added].slice(0, MAX_PHOTOS))
    setReading(false)
  }

  return (
    <div role="group" aria-label={t.title} className="flex flex-col gap-1.5">
      <span className="text-[0.8125rem] leading-none font-medium">{t.title}</span>
      <ul className="grid grid-cols-3 gap-2">
        {photos.map((photo, i) => (
          <li key={photo.url} className="relative aspect-square overflow-hidden rounded-lg ring-1 ring-foreground/10">
            <img src={photo.url} alt={`${t.title} ${i + 1}`} className="size-full bg-muted object-cover" />
            {i === 0 && <span className="absolute bottom-1 left-1 rounded-md bg-background/85 px-1.5 py-0.5 text-xs font-medium">{t.cover}</span>}
            {!disabled && (
              <>
                {i > 0 && (
                  <Button type="button" variant="neutral" size="icon" className="absolute bottom-1 left-1 size-10 bg-background/85 md:size-7" aria-label={fill(t.makeCover, { n: i + 1 })} title={fill(t.makeCover, { n: i + 1 })} onClick={() => onChange(now => [photo, ...now.filter(p => p !== photo)])}>
                    <Star />
                  </Button>
                )}
                <Button type="button" variant="neutral" size="icon" className="absolute top-1 right-1 size-10 bg-background/85 md:size-7" aria-label={fill(t.remove, { n: i + 1 })} onClick={() => { setError(""); onChange(now => now.filter(p => p !== photo)) }}>
                  <X />
                </Button>
              </>
            )}
          </li>
        ))}
        {!disabled && photos.length < MAX_PHOTOS && (
          <li className="aspect-square">
            <button
              type="button"
              disabled={reading}
              onClick={() => input.current?.click()}
              className="flex size-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-input px-1 text-center text-xs text-muted-foreground transition-colors outline-none hover:bg-muted/60 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {reading ? <LoaderCircle className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
              {t.add}
            </button>
          </li>
        )}
      </ul>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label={t.add}
        onChange={e => {
          const files = [...(e.target.files ?? [])]
          // Vacío: así se puede volver a elegir la misma.
          e.target.value = ""
          if (files.length) void add(files)
        }}
      />
      <p role="status" className={error ? "text-xs text-delete-ink" : "text-xs text-muted-foreground"}>{error || t.hint}</p>
    </div>
  )
}
