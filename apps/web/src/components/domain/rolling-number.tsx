// Un número que se actualiza a la vista (contadores, indicadores): los dígitos ruedan al cambiar, como un odómetro.
// Con movimiento reducido cambia de una. Mismo formato que lib/format.ts: "$ 1.143.900", "12,5 %".
import NumberFlow, { type Format } from "@number-flow/react"
import { cn } from "@/lib/utils"

const FORMATS = {
  number: { maximumFractionDigits: 0 },
  currency: { maximumFractionDigits: 0 },
  percent: { maximumFractionDigits: 1 },
} as const satisfies Record<string, Format>

export function RollingNumber({ value, format = "number", className }: { value: number; format?: keyof typeof FORMATS; className?: string }) {
  return (
    <NumberFlow
      value={format === "currency" ? Math.round(value) : value}
      locales="es-AR"
      format={FORMATS[format]}
      prefix={format === "currency" ? "$ " : undefined}
      suffix={format === "percent" ? " %" : undefined}
      className={cn("tabular-nums", className)}
    />
  )
}
