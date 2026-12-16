/** Hasta cuántas fotos lleva un artículo. El mismo límite está en la API (modules/manager/photos.ts). */
export const MAX_PHOTOS = 3
const MAX_SIDE = 1200

export const photoUrl = (id: string) => `/api/photos/${id}`

/** Achica la foto antes de subirla: la de un celular pasa de varios MB a unos 100 KB. Si no es una imagen, falla. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  // Ya la devuelve derecha, según la orientación con la que se sacó.
  const image = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const context = canvas.getContext("2d")!
  // Un PNG sin fondo se perdería en el tema oscuro.
  context.fillStyle = "white"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = "high"
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  const encode = (type: string) => new Promise<Blob | null>(done => canvas.toBlob(done, type, 0.82))
  const webp = await encode("image/webp")
  // Safari no escribe WebP: devuelve un PNG, mucho más pesado.
  const result = webp?.type === "image/webp" ? webp : await encode("image/jpeg")
  if (!result) throw new Error("toBlob")
  return result
}
