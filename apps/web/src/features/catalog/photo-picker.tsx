// Fotos de un artículo en su formulario: se eligen o se sacan acá y se suben recién al guardar.
import { useEffect, useRef, useState } from "react"
import { ImagePlus, LoaderCircle, Star, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { fill } from "@/lib/format"
import { MAX_FILE_MB, MAX_PHOTOS, photoUrl, preparePhoto } from "@/lib/photos"
import copy from "./copy.json"

const t = copy.photos

/** `blob` y su `thumbnail`: todavía no se subió. */
export type PhotoDraft = { url: string; id?: string; blob?: Blob; thumbnail?: Blob }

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
    const chosen = files.slice(0, free)
    const allowed = chosen.filter(f => f.size <= MAX_FILE_MB * 1024 * 1024)
    if (allowed.length < chosen.length) setError(fill(t.tooBig, { max: MAX_FILE_MB }))
    const added: PhotoDraft[] = []
    // De a una: tres fotos de celular abiertas a la vez pueden agotar la memoria del teléfono.
    for (const file of allowed) {
      try {
        const { photo, thumbnail } = await preparePhoto(file)
        added.push({ blob: photo, thumbnail, url: URL.createObjectURL(photo) })
      } catch {
        setError(t.unreadable)
      }
    }
    urls.current.push(...added.map(p => p.url))
    onChange(now => [...now, ...added].slice(0, MAX_PHOTOS))
    setReading(false)
  }

  return (
    <div role="group" aria-label={t.title} className="flex flex-col gap-1.5">
      <span className="text-[0.8125rem] leading-none font-medium">{t.title}</span>
      <ul className="grid grid-cols-3 gap-2">
        {photos.map((photo, i) => (
          <li key={photo.url} className="relative aspect-4/3 overflow-hidden rounded-lg ring-1 ring-foreground/10">
            <img src={photo.url} alt={`${t.title} ${i + 1}`} decoding="async" className="size-full bg-muted object-cover" />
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
          <li className="aspect-4/3">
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
