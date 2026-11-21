// Esqueletos de carga: misma forma que lo que va a aparecer (tarjeta con encabezado, cuerpo y pie con su
// separador), así al llegar los datos nada salta de lugar. Una función por pantalla, elegida en el router.
import type { ReactNode } from "react"
import { Card, CardFooter } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

type Body = "lines" | "list" | "chart" | "bars" | "donut" | "stat" | "table" | "form"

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
    case "donut":
      return (
        <div className="flex flex-col items-center gap-5 @lg:flex-row">
          <Skeleton className="size-48 shrink-0 rounded-full" />
          <div className="flex w-full flex-1 flex-col gap-3">
            {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-4 w-full" />)}
          </div>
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
    case "form":
      return (
        <div className="flex flex-col gap-5">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-9 w-full" />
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

const pill = (w: string) => <Skeleton className={cn("h-9 rounded-lg", w)} />
const tabs = (n: number) => (
  <div className="mb-4 flex h-9 w-fit gap-1 rounded-lg bg-muted p-[3px]">
    {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-full w-20 bg-background/60" />)}
  </div>
)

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
      <HeaderSkeleton />
      <KpisSkeleton />
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <CardSkeleton body="donut" className="lg:col-span-3" />
        <CardSkeleton body="bars" className="lg:col-span-2" />
      </div>
      <CardSkeleton body="chart" className="mt-4" />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <CardSkeleton body="list" rows={5} />
        <CardSkeleton body="list" rows={3} />
      </div>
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
      <HeaderSkeleton actions={pill("w-52")} />
      <div className="mb-4 flex flex-wrap gap-2">{pill("w-64")}{pill("w-40")}{pill("w-40")}</div>
      <CardSkeleton body="table" rows={8} description={false} />
    </Loading>
  )
}

export function SellersSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton actions={pill("w-52")} />
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} body="lines" rows={3} />)}
      </div>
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
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} size="sm" />)}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <CardSkeleton body="list" rows={4} />
        <CardSkeleton body="chart" />
      </div>
    </Loading>
  )
}

export function SettingsSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton />
      {tabs(5)}
      <div className="grid gap-4 lg:grid-cols-2">
        <CardSkeleton body="form" rows={3} />
        <CardSkeleton body="form" rows={3} />
      </div>
    </Loading>
  )
}

export function GenericSkeleton() {
  return (
    <Loading>
      <HeaderSkeleton />
      <div className="grid gap-4 lg:grid-cols-2">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </Loading>
  )
}
