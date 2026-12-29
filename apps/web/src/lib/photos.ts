/** Hasta cuántas fotos lleva un artículo. El mismo límite está en la API (modules/manager/photos.ts). */
export const MAX_PHOTOS = 3
/** Una foto de celular pesa hasta unos 15 MB; más que esto puede cerrar la pestaña del teléfono al abrirla. */
export const MAX_FILE_MB = 25

/** Todas quedan en 4:3 y con la misma medida tope; `aspect-4/3` en las pantallas. */
const RATIO = 4 / 3
const LARGE_WIDTH = 1200
/** Para listas y tarjetas: alcanza para una tarjeta del catálogo en una pantalla de alta densidad. */
const SMALL_WIDTH = 480

/** `large`: la foto entera, para verla en grande; si no, la chica. */
export const photoUrl = (id: string, large = false) => `/api/photos/${id}${large ? "" : "?size=small"}`

/**
 * Lleva la foto a 4:3 antes de subirla, y arma su versión chica. No recorta nunca, para no cortar el producto: si no
 * era 4:3, completa con blanco. Tampoco agranda. Si no es una imagen, falla.
 */
export async function preparePhoto(file: Blob): Promise<{ photo: Blob; thumbnail: Blob }> {
  // Ya la devuelve derecha, según la orientación con la que se sacó.
  const image = await createImageBitmap(file)
  try {
    const natural = Math.max(image.width, image.height * RATIO)
    const photo = await draw(image, Math.min(LARGE_WIDTH, natural))
    return { photo, thumbnail: await draw(image, Math.min(SMALL_WIDTH, natural)) }
  } finally {
    image.close()
  }
}

async function draw(image: ImageBitmap, width: number): Promise<Blob> {
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(4, Math.round(width))
  canvas.height = Math.round(canvas.width / RATIO)
  const context = canvas.getContext("2d")!
  context.fillStyle = "white"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = "high"
  const scale = Math.min(canvas.width / image.width, canvas.height / image.height)
  const w = image.width * scale, h = image.height * scale
  context.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
  const encode = (type: string) => new Promise<Blob | null>(done => canvas.toBlob(done, type, 0.82))
  const webp = await encode("image/webp")
  // Safari no escribe WebP: devuelve un PNG, mucho más pesado.
  const result = webp?.type === "image/webp" ? webp : await encode("image/jpeg")
  if (!result) throw new Error("toBlob")
  return result
}
