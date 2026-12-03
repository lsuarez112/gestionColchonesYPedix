// Etiquetas de 60 × 40 mm para pegar en cada artículo: las mismas en una hoja A4 (para cortar) o de a una en
// una impresora de etiquetas. Medidas y páginas en index.css.
import { useState } from "react"
import { Printer, Tags } from "lucide-react"
import type { Product } from "@/api/types"
import { CodeImage } from "@/components/domain/code-image"
import { PrintPortal } from "@/components/domain/print-portal"
import { Button } from "@/components/ui/button"
import { productUrl } from "@/lib/codes"
import { plural } from "@/lib/format"
import copy from "./copy.json"
import { ItemEditor, type DraftItem } from "./item-editor"
import { PanelBlock, PanelBody, PanelFooter, PanelHeader } from "./panel-dialog"

const t = copy.labels
type Format = keyof typeof t.formats

/** Punto de una impresora térmica de 203 dpi: con módulos de puntos enteros, las barras salen parejas. */
const DOT_MM = 0.125

/** Agranda un código hasta `maxMm`. Con módulos de menos de 0,25 mm un teléfono no lo lee: no se imprime. */
const fit = (unitsPerModule: number, maxMm: number, maxModuleMm: number) => (el: HTMLElement | null) => {
  const svg = el?.querySelector("svg")
  if (!el || !svg) return
  const modules = svg.viewBox.baseVal.width / unitsPerModule
  const size = Math.min(Math.floor(maxMm / modules / DOT_MM) * DOT_MM, maxModuleMm)
  el.hidden = size < 2 * DOT_MM
  el.style.width = `${modules * size}mm`
}
// Unidades del SVG de bwip-js por módulo: 4 en el QR, 2 en las barras.
const fitQr = fit(4, 22, 0.75)
const fitBarcode = fit(2, 51, 0.375)

function ProductLabel({ product }: { product: Product }) {
  return (
    <div className="product-label">
      <div className="flex items-center gap-[2.5mm]">
        <div ref={fitQr} className="shrink-0">
          <CodeImage type="qr" value={productUrl(product.sku)} label={t.qr.replace("{sku}", product.sku)} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-4 text-[9pt] leading-tight font-semibold">{product.name}</p>
          <p className="mt-[1mm] font-mono text-[9pt] leading-tight break-all">{product.sku}</p>
        </div>
      </div>
      <div ref={fitBarcode} className="mx-auto">
        <CodeImage type="barcode" value={product.sku} label={t.barcode.replace("{sku}", product.sku)} />
      </div>
    </div>
  )
}

export function LabelsPanel({ products, initial }: { products: Product[]; initial: DraftItem[] }) {
  const [items, setItems] = useState(initial)
  const [format, setFormat] = useState<Format>("sheet")
  const [printing, setPrinting] = useState(false)
  const labels = items.flatMap(({ sku, quantity }) => {
    const product = products.find(p => p.sku === sku)
    return product ? Array.from({ length: quantity ?? 0 }, () => product) : []
  })

  return (
    <>
      <PanelHeader title={t.title} description={t.description} />
      <PanelBody>
        <PanelBlock title={t.format}>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(t.formats) as Format[]).map(key => (
              <label
                key={key}
                className="relative flex min-h-11 cursor-pointer flex-col rounded-lg border px-3 py-2 has-checked:border-ring has-checked:bg-muted has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
              >
                <input type="radio" name="format" className="absolute opacity-0" checked={format === key} onChange={() => setFormat(key)} />
                <span className="font-medium">{t.formats[key][0]}</span>
                <span className="text-xs text-muted-foreground">{t.formats[key][1]}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t.scaleHint}</p>
        </PanelBlock>
        {/* Lugar para los resultados de la búsqueda, que se abren encima. */}
        <div className="flex min-h-80 flex-col gap-4">
          <ItemEditor products={products} items={items} onChange={setItems} />
          {!items.length && (
            <div className="flex flex-col items-center gap-3 py-4 text-center text-muted-foreground">
              <p className="max-w-64 text-pretty">{t.empty}</p>
              <Button variant="outline" className="h-11 text-foreground" onClick={() => setItems(products.filter(p => p.active).map(p => ({ sku: p.sku, quantity: 1 })))}>
                <Tags />{t.oneOfEach}
              </Button>
            </div>
          )}
        </div>
      </PanelBody>
      <PanelFooter>
        <Button variant="primary" disabled={!labels.length || printing} onClick={() => setPrinting(true)}>
          <Printer />{t.print}{labels.length > 0 && ` ${plural(labels.length, t.count[0], t.count[1])}`}
        </Button>
      </PanelFooter>
      {printing && (
        <PrintPortal onDone={() => setPrinting(false)}>
          {/* Pisa el A4 de index.css solo mientras se imprime esto. */}
          {format === "roll" && <style>{"@page { size: 60mm 40mm; margin: 0 }"}</style>}
          <div className={format === "roll" ? "label-roll" : "label-sheet"}>
            {labels.map((product, i) => <ProductLabel key={i} product={product} />)}
          </div>
        </PrintPortal>
      )}
    </>
  )
}
