// Esqueletos de carga: misma forma que lo que va a aparecer (tarjeta con encabezado, cuerpo y pie con su
// separador), así al llegar los datos nada salta de lugar. Una función por pantalla, elegida en el router.
import type { ReactNode } from "react"
import { Card, CardFooter } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

type Body = "lines" | "list" | "chart" | "bars" | "stat" | "table"

function BodySkeleton({ body, rows = 4 }: { body: Body; rows?: number }) {
  switch (body) {
    case "stat":
      return (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3 w-40" />
        </div>
      )
    case "chart":
      return <Skeleton className="h-56 w-full sm:h-64" />
    case "bars":
      return (
        <div className="flex h-48 items-end gap-3">
          {[30, 55, 40, 80, 65, 45].map((h, i) => (
            <Skeleton key={i} className="flex-1" style={{ height: `${h}%` }} />
          ))}
        </div>
      )
    case "list":
      return (
        <div className="flex flex-col gap-4">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-3.5 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      )
    case "table":
      return (
        <div className="flex flex-col divide-y">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex items-center gap-4 py-3">
              <Skeleton className="h-3.5 w-14" />
              <Skeleton className="h-3.5 flex-1" />
              <Skeleton className="hidden h-3.5 w-24 sm:block" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-3.5 w-16" />
            </div>
          ))}
        </div>
      )
    default:
      return (
        <div className="flex flex-col gap-2.5">
          {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={cn("h-3.5", i % 3 === 2 ? "w-2/3" : "w-full")} />)}
        </div>
      )
  }
}

/** Una tarjeta como ContentCard, sin datos. `footer` deja el pie con su separador (enlace o acciones). */
export function CardSkeleton({ body = "lines", rows, size = "default", footer = true, description = true, className }: {
  body?: Body
  rows?: number
  size?: "default" | "sm"
  footer?: boolean
  description?: boolean
  className?: string
}) {
  const sm = size === "sm"
  return (
    <Card size={size} className={cn("@container min-w-0 gap-0 py-0 [--card-spacing:--spacing(5)] data-[size=sm]:[--card-spacing:--spacing(4)]", className)}>
      <div className={cn("flex flex-col gap-2 px-(--card-spacing) pt-(--card-spacing)", sm ? "pb-2" : "pb-4")}>
        <Skeleton className={cn("h-4", sm ? "w-20" : "w-40")} />
        {description && !sm && <Skeleton className="h-3 w-64 max-w-full" />}
      </div>
      <div className="px-(--card-spacing) pb-4">
        <BodySkeleton body={sm ? "stat" : body} rows={rows} />
      </div>
      {footer && (
        <CardFooter>
          <Skeleton className="h-3.5 w-24" />
        </CardFooter>
      )}
    </Card>
  )
}

function HeaderSkeleton({ actions }: { actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-3.5 w-80 max-w-full" />
      </div>
      {actions}
    </div>
  )
}

/** Botón o campo: alto de dedo en el teléfono. */
const pill = (w: string) => <Skeleton className={cn("h-11 rounded-lg md:h-8", w)} />
const tabs = (n: number) => (
  <div className="mb-4 flex h-9 w-fit gap-1 rounded-lg bg-muted p-[3px]">
    {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-full w-20 bg-background/60" />)}
  </div>
)

/** Pantalla de listado: filtros y tabla en escritorio, tarjetas en el teléfono. `columns` son los anchos de cada celda;
 *  la que dice flex-1 lleva dos renglones. */
function ListSkeleton({ columns, filters, mobileFilters, lines = 3 }: { columns: string[]; filters: string[]; mobileFilters: ReactNode; lines?: number }) {
  return (
    <>
      <div className="hidden md:block">
        <div className="mb-3 flex gap-2">
          {filters.map((w, i) => <Skeleton key={i} className={cn("h-8 rounded-lg", w)} />)}
        </div>
        <div className="divide-y rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
          {Array.from({ length: 9 }, (_, row) => (
            <div key={row} className={cn("flex items-center gap-8 px-4", row ? "h-13" : "h-10")}>
              {columns.map((w, i) => (
                <div key={i} className={cn("flex flex-col gap-1.5", w)}>
                  <Skeleton className={cn("h-3.5", w === "flex-1" ? "w-40" : "w-full", !row && "h-3 opacity-60")} />
                  {row > 0 && w === "flex-1" && <Skeleton className="h-2.5 w-24" />}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="md:hidden">
        <div className="mb-3 flex flex-col gap-2">{mobileFilters}</div>
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex gap-4 rounded-xl bg-panel p-3.5 shadow-card ring-1 ring-foreground/10">
              <div className="flex flex-1 flex-col gap-2.5">
                {Array.from({ length: lines }, (_, l) => <Skeleton key={l} className={cn("h-3.5", ["w-1/3", "w-3/4", "w-1/2"][l % 3])} />)}
              </div>
              <Skeleton className="h-5 w-16" />
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

/** Contenedor común: anuncia la carga una vez y oculta las formas a los lectores de pantalla. */
function Loading({ children }: { children: ReactNode }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <div aria-hidden="true">{children}</div>
    </div>
  )
}

/** Indicadores: en el teléfono una sola tarjeta 2×2 (como la real); desde sm, una tarjeta por indicador. */
function KpisSkeleton() {
  return (
    <>
      <div className="grid grid-cols-2 overflow-hidden rounded-xl bg-panel shadow-card ring-1 ring-foreground/10 sm:hidden">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={cn("flex flex-col gap-2 p-3.5", i % 2 === 0 && "border-r", i < 2 && "border-b")}>
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="hidden gap-4 sm:grid sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} size="sm" />)}
      </div>
    </>
  )
}

export function TodaySkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={pill("w-32")} />
      <KpisSkeleton />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <CardSkeleton body="list" rows={2} description={false} />
        <CardSkeleton body="list" rows={2} description={false} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <CardSkeleton body="list" rows={3} description={false} className="lg:col-span-3" />
        <CardSkeleton body="bars" className="lg:col-span-2" />
      </div>
      <CardSkeleton body="chart" className="mt-4" />
    </Loading>
  )
}

export function AlertsSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={pill("w-56")} />
      <div className="mb-4 flex flex-wrap gap-2">{pill("w-44")}{pill("w-44")}{pill("w-56")}</div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <CardSkeleton body="list" rows={6} description={false} footer={false} />
        <CardSkeleton body="table" rows={4} className="hidden lg:flex" />
      </div>
    </Loading>
  )
}

export function OrdersSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={<div className="hidden md:block">{pill("w-32")}</div>} />
      <ListSkeleton
        columns={["w-14", "w-20", "flex-1", "w-24", "w-24", "w-20", "w-5"]}
        filters={["flex-1", "w-40", "w-24", "w-44"]}
        mobileFilters={<div className="flex gap-2">{pill("flex-1")}{pill("w-24")}</div>}
        lines={4}
      />
    </Loading>
  )
}

export function OrderEditSkeleton() {
  return (
    <Loading>
      <Skeleton className="mb-4 h-4 w-16" />
      <HeaderSkeleton />
      <Skeleton className="mb-4 h-18 w-full rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <CardSkeleton body="list" rows={5} description={false} footer={false} />
        <CardSkeleton body="lines" rows={8} description={false} footer={false} />
      </div>
    </Loading>
  )
}

export function LinkProductsSkeleton() {
  return (
    <Loading>
      <Skeleton className="mb-4 h-4 w-16" />
      <HeaderSkeleton />
      <Skeleton className="mb-4 h-15 w-full rounded-xl" />
      <CardSkeleton body="list" rows={5} description={false} footer={false} />
    </Loading>
  )
}

export function VariantsSkeleton() {
  return (
    <Loading>
      <Skeleton className="mb-4 h-4 w-32" />
      <HeaderSkeleton />
      <CardSkeleton body="list" rows={3} description={false} footer={false} />
    </Loading>
  )
}

export function SellersSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={pill("w-40")} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} body="lines" rows={6} className={cn(i > 1 && "max-md:hidden")} />)}
      </div>
      <Skeleton className="mt-8 mb-4 h-4 w-36" />
      <CardSkeleton body="table" rows={4} description={false} footer={false} />
    </Loading>
  )
}

export function SellerDetailSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={<div className="flex gap-2">{pill("w-28")}{pill("w-32")}</div>} />
      {tabs(5)}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} size="sm" />)}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <CardSkeleton body="chart" />
        <CardSkeleton body="list" rows={4} />
      </div>
    </Loading>
  )
}

export function ReportsSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={pill("w-28")} />
      {tabs(2)}
      <KpisSkeleton />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <CardSkeleton body="list" rows={4} />
        <CardSkeleton body="chart" />
      </div>
      <CardSkeleton body="chart" className="mt-4" />
    </Loading>
  )
}

export function SettingsSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton />
      {tabs(4)}
      <div className="flex flex-col gap-4">
        <CardSkeleton body="list" rows={3} footer={false} />
        <CardSkeleton body="list" rows={1} description={false} footer={false} />
      </div>
    </Loading>
  )
}

export function StockSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={<div className="flex gap-2">{pill("w-24")}{pill("w-28")}</div>} />
      <ListSkeleton columns={["flex-1", "w-20", "w-14", "w-14", "w-14", "w-20"]} filters={["flex-1", "w-36", "w-56"]} mobileFilters={<>{pill("w-full")}{pill("w-full")}{pill("w-full")}</>} lines={2} />
    </Loading>
  )
}

export function CatalogSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={<div className="flex gap-2">{pill("w-28")}{pill("w-32")}</div>} />
      <div className="mb-4 flex flex-col gap-2 md:flex-row">{pill("w-full md:w-auto md:flex-1")}{pill("w-full md:w-44")}{pill("w-full md:w-36")}{pill("w-full md:w-36")}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 2xl:grid-cols-5">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-xl bg-panel shadow-card ring-1 ring-foreground/10">
            <Skeleton className="aspect-4/3 w-full rounded-none" />
            <div className="flex flex-col gap-2 p-3">
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </Loading>
  )
}

export function PaymentsSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={pill("w-28")} />
      <CardSkeleton body="list" rows={6} />
    </Loading>
  )
}

export function DocumentsSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={pill("w-24")} />
      <ListSkeleton columns={["w-32", "w-20", "flex-1", "w-44", "w-20"]} filters={["flex-1", "w-36"]} mobileFilters={<>{pill("w-full")}{pill("w-full")}</>} />
    </Loading>
  )
}

export function ScanSkeleton() {
  return (
    <Loading>
      <div className="mx-auto grid max-w-5xl gap-3 lg:grid-cols-[24rem_1fr] lg:gap-6">
        <div className="-mt-3 flex flex-col gap-2 md:mt-0">
          <div className="grid grid-cols-5 gap-1">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>
          <div className="flex gap-2"><Skeleton className="h-11 flex-1 rounded-lg" /><Skeleton className="size-11 rounded-lg" /></div>
          <Skeleton className="h-[clamp(8.5rem,24svh,17rem)] rounded-xl md:h-28" />
        </div>
        <div className="flex flex-col items-center gap-3 py-12">
          <Skeleton className="h-20 w-36 rounded-xl" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-56" />
        </div>
      </div>
    </Loading>
  )
}
