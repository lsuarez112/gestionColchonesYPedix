import { useState } from "react"
import { Popover } from "@base-ui/react/popover"
import type { Seller } from "@/api"
import {
  ColorPicker, ColorPickerArea, ColorPickerAreaThumb, ColorPickerControl, ColorPickerEyeDropperTrigger, ColorPickerInput, ColorPickerSlider,
  ColorPickerSwatchPreview, ColorPickerView,
} from "@/components/ui/color-picker"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import copy from "./copy.json"

const t = copy.sellers
export const SERIES = [1, 2, 3, 4, 5]

/** Un color del tema como "#rrggbb": el selector arranca desde el que el vendedor ya tiene. */
function seriesHex(series: number) {
  const ctx = document.createElement("canvas").getContext("2d")
  if (!ctx) return "#3b82f6"
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(`--series-${series}`)
  ctx.fillRect(0, 0, 1, 1)
  return `#${Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), n => n.toString(16).padStart(2, "0")).join("")}`
}

/**
 * El código del color y, en el círculo, el selector. En el FormData va `color`, vacío mientras no se toque: el vendedor
 * sigue con el de su serie, que se adapta al tema. Guarda su estado: arrastrar no redibuja el resto del formulario.
 */
export function SellerColorField({ initial }: { initial: Pick<Seller, "series" | "color"> }) {
  const [start] = useState(() => initial.color ?? seriesHex(initial.series))
  const [color, setColor] = useState(initial.color)
  const [open, setOpen] = useState(false)

  return (
    <Field>
      <FieldLabel htmlFor="seller-color">{t.color}</FieldLabel>
      <input type="hidden" name="color" value={color ?? ""} />
      {/* `inline`: el panel flotante lo pone Base UI. El de Ark quedaría detrás del diálogo, que se queda con el foco. */}
      <ColorPicker
        inline
        defaultValue={start}
        defaultFormat="hsba"
        onValueChange={e => {
          const next = e.value.toString("hex").toLowerCase()
          setColor(c => (c === null && next === start ? null : next))
        }}
        className="w-full"
      >
        <Popover.Root open={open} onOpenChange={setOpen}>
          <ColorPickerControl className="relative w-full">
            <Popover.Trigger
              type="button"
              aria-label={t.openPicker}
              className="absolute left-0 grid size-11 md:size-9 place-items-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ColorPickerSwatchPreview className="size-6 md:size-5" />
            </Popover.Trigger>
            <ColorPickerInput channel="hex" asChild>
              <Input id="seller-color" className="h-11 pl-11 font-mono uppercase md:h-9 md:pl-9" autoComplete="off" spellCheck={false} />
            </ColorPickerInput>
          </ColorPickerControl>
          <Popover.Portal>
            <Popover.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={8} className="z-50">
              <Popover.Popup
                aria-label={t.openPicker}
                // Los controles de Ark se quedan con la tecla: sin esto, Esc no cierra.
                onKeyDownCapture={e => {
                  if (e.key !== "Escape") return
                  e.stopPropagation()
                  setOpen(false)
                }}
                className="w-64 rounded-lg bg-popover p-3 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
              >
                <ColorPickerView format="hsba">
                  <ColorPickerArea>
                    <ColorPickerAreaThumb />
                  </ColorPickerArea>
                  <div className="flex min-h-11 items-center gap-3 md:min-h-8">
                    {"EyeDropper" in window && <ColorPickerEyeDropperTrigger type="button" />}
                    <ColorPickerSlider channel="hue" className="flex-1" />
                  </div>
                </ColorPickerView>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </ColorPicker>
    </Field>
  )
}
