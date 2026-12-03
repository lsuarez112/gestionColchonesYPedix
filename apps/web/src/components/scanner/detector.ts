// Lectura con ZXing (WebAssembly) en todos los navegadores: Safari no trae BarcodeDetector. El .wasm se sirve
// desde la app, no desde un CDN, y se baja recién al abrir el lector.
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url"

type Detector = { detect: (source: ImageBitmapSource) => Promise<{ rawValue: string }[]> }
let detector: Promise<Detector> | undefined

async function load(): Promise<Detector> {
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill")
  prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) } })
  return new BarcodeDetector({ formats: ["qr_code", "code_128", "ean_13", "ean_8", "upc_a", "upc_e", "code_39", "itf"] })
}

/** Textos de los códigos que se ven en la imagen. */
export async function detectCodes(source: ImageBitmapSource): Promise<string[]> {
  detector ??= load().catch((error: unknown) => {
    detector = undefined // sin señal al bajar el lector: se reintenta
    throw error
  })
  const codes = await (await detector).detect(source)
  return [...new Set(codes.map(c => c.rawValue).filter(Boolean))]
}
