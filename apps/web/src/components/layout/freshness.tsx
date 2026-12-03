// Frescura de los datos en la barra superior: cuándo fue la última lectura, leer ahora y cada cuánto se
// lee sola (cada N minutos o todos los días a una hora fija, con la rueda). Siempre a la vista (critica.md §1.2).
import { useEffect, useRef, useState } from "react"
import { RefreshCw } from "lucide-react"
import { useDataRefresh } from "@/api"
import { MorphPopover } from "@/components/kokonutui/morph-popover"
import { WheelPicker, wheelRange } from "@/components/kokonutui/wheel-picker"
import { Button, buttonVariants } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { INTERVALS, setRefreshSchedule, useAutoRefresh, useNow, useRefreshSchedule } from "@/lib/auto-refresh"
import { daysAgo, formatTime, timeAgo } from "@/lib/format"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { NAV } from "./navigation"
import { useNavCounts } from "./use-nav-counts"

const f = NAV.freshness
const two = (n: number) => String(n).padStart(2, "0")
const COLUMNS = [
  { id: "hour", label: f.hours, loop: true, className: "w-16", options: wheelRange(24, two) },
  { id: "minute", label: f.minutes, loop: true, className: "w-16", options: wheelRange(12, two, 5) },
]

export function Freshness() {
  const { minutesSinceRead, offline } = useNavCounts()
  const { refresh, refreshing, refreshedAt } = useDataRefresh()
  const schedule = useRefreshSchedule()
  const now = useNow()
  // Antes de la primera lectura en esta sesión, la última es la que trae el dato de las tiendas.
  const [openedAt] = useState(() => Date.now())
  const lastRead = refreshedAt ?? new Date(openedAt - minutesSinceRead * 60_000)
  const minutes = Math.max(0, Math.round((now.getTime() - lastRead.getTime()) / 60_000))
  const next = useAutoRefresh(refresh, lastRead)

  // Aviso solo al terminar una lectura pedida a mano; las automáticas no interrumpen.
  const manual = useRef(false)
  const wasRefreshing = useRef(false)
  useEffect(() => {
    if (wasRefreshing.current && !refreshing && manual.current) {
      manual.current = false
      toast.success(f.readDone)
    }
    wasRefreshing.current = refreshing
  }, [refreshing])
  const readNow = () => {
    manual.current = true
    refresh()
  }

  const [h, m] = schedule.time.split(":")
  const mode = schedule.mode === "interval" ? String(schedule.minutes) : schedule.mode
  const when = next && `${daysAgo(next) === 0 ? f.today : f.tomorrow} ${formatTime(next)}`
  const status = `${f.lastRead} ${timeAgo(minutes)}${offline ? ` · ${offline} ${f.offline}` : ""}`
  const spin = refreshing && "animate-spin motion-reduce:animate-none"

  return (
    <MorphPopover
      align="end"
      width={300}
      title={f.title}
      icon={<RefreshCw className={cn(spin)} />}
      triggerLabel={`${status}. ${f.open}`}
      triggerClassName={cn(buttonVariants({ variant: "outline", size: "sm" }), "relative ml-auto gap-2 rounded-full font-normal after:absolute after:inset-x-0 after:-inset-y-2 md:after:hidden")}
      trigger={
        <>
          <span className={cn("size-1.5 rounded-full", offline ? "bg-delete" : "bg-accept")} />
          <span>
            <span className="hidden sm:inline">{f.lastRead} </span>
            {refreshing ? f.reading : timeAgo(minutes)}
            {offline > 0 && <span className="text-delete-ink"> · {offline} {f.offline}</span>}
          </span>
          <RefreshCw className={cn("text-muted-foreground", spin)} />
        </>
      }
    >
      <div className="flex flex-col gap-3 px-3.5 pt-1 pb-3.5">
        <p className="text-[0.8125rem] text-muted-foreground" aria-live="polite">{refreshing ? f.reading : status}</p>
        <Button variant="primary" onClick={readNow} disabled={refreshing}>
          <RefreshCw className={cn(spin)} />
          {refreshing ? f.reading : f.reread}
        </Button>

        <hr className="border-border" />

        <div className="flex flex-col gap-2">
          <span className="text-[0.8125rem] font-medium" id="auto-refresh-label">{f.auto}</span>
          <ToggleGroup
            aria-labelledby="auto-refresh-label"
            variant="outline"
            spacing={1}
            className="grid w-full grid-cols-3"
            value={[mode]}
            onValueChange={v => {
              const pick = v[0]
              if (!pick) return
              if (pick === "off" || pick === "daily") setRefreshSchedule({ mode: pick })
              else setRefreshSchedule({ mode: "interval", minutes: Number(pick) })
            }}
          >
            <ToggleGroupItem value="off">{f.off}</ToggleGroupItem>
            {INTERVALS.map(n => (
              <ToggleGroupItem key={n} value={String(n)}>{n < 60 ? `${n} min` : "1 h"}</ToggleGroupItem>
            ))}
            <ToggleGroupItem value="daily">{f.daily}</ToggleGroupItem>
          </ToggleGroup>
        </div>

        {schedule.mode === "daily" && (
          <WheelPicker
            label={f.dailyLabel}
            columns={COLUMNS}
            value={{ hour: String(Number(h)), minute: String(Number(m) - (Number(m) % 5)) }}
            onValueChange={v => setRefreshSchedule({ time: `${two(Number(v.hour))}:${two(Number(v.minute))}` })}
          />
        )}

        <p className="text-xs text-muted-foreground">{when ? `${f.next} ${when}` : f.manualOnly}</p>
      </div>
    </MorphPopover>
  )
}
