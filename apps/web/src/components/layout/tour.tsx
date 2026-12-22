// Tutorial de cada pantalla con react-joyride. Se abre solo la primera vez que alguien entra a una pantalla,
// salvo que haya pedido no verlos más; desde el menú del rayo se recorre el de la pantalla actual cuando quiera.
import { useEffect, useState } from "react"
import { useLocation } from "react-router"
import { EVENTS, Joyride, type Step, type TooltipRenderProps } from "react-joyride"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import TOURS from "@/data/tours.json"
import { fill } from "@/lib/format"
import { toast } from "@/lib/toast"
import { onReplayTour, saveTours, sectionFor, stepsOnScreen, toursState, type TourSection } from "@/lib/tours"

const t = TOURS.labels
/** Lo que tarda una pantalla en traer sus datos y acomodarse antes de señalar algo. */
const SETTLE_MS = 1200

export function Tour() {
  const { pathname } = useLocation()
  // Cada pantalla, su propio estado: al navegar se corta el tutorial que estaba abierto.
  return <TourRunner key={pathname} section={sectionFor(pathname)} />
}

function TourRunner({ section }: { section: TourSection | null }) {
  const [run, setRun] = useState<{ id: number; steps: Step[] } | null>(null)

  useEffect(() => {
    if (!section) return
    const start = (manual: boolean) => {
      // Con un diálogo abierto (un pedido, un artículo) no se tapa lo que se está haciendo.
      if (!manual && document.querySelector("[role=dialog], [role=alertdialog]")) return
      const steps = stepsOnScreen(section)
      if (!steps.length) {
        if (manual) toast(t.none)
        return
      }
      setRun({
        id: Date.now(),
        steps: steps.map(s => ({ target: `[data-tour="${s.target}"]`, title: s.title, content: s.content, ...(s.placement && { placement: s.placement }), data: { section } })),
      })
    }
    const stop = onReplayTour(() => start(true))
    const { off, seen } = toursState()
    const timer = off || seen.includes(section) ? undefined : setTimeout(() => start(false), SETTLE_MS)
    return () => {
      stop()
      clearTimeout(timer)
    }
  }, [section])

  if (!run || !section) return null
  return (
    <Joyride
      key={run.id}
      run
      continuous
      scrollToFirstStep
      steps={run.steps}
      tooltipComponent={TourTooltip}
      options={{
        skipBeacon: true,
        zIndex: 70,
        overlayColor: "rgb(0 0 0 / 0.55)",
        arrowColor: "var(--popover)",
        spotlightRadius: 12,
        spotlightPadding: 6,
        // Debajo de la barra de arriba, que queda fija.
        scrollOffset: 96,
        // Un toque afuera o Escape no lo cierran por accidente: para eso está la cruz.
        overlayClickAction: false,
        dismissKeyAction: false,
      }}
      onEvent={data => {
        if (data.type !== EVENTS.TOUR_END) return
        void saveTours({ seen: section })
        setRun(null)
      }}
    />
  )
}

function TourTooltip({ index, size, isLastStep, step, backProps, primaryProps, skipProps, tooltipProps, controls }: TooltipRenderProps) {
  const section = (step.data as { section: TourSection }).section
  const stopAll = () => {
    void saveTours({ off: true, seen: section })
    controls.skip("button_skip")
    toast.success(t.stopped, { description: t.stoppedDescription })
  }
  return (
    <div
      {...tooltipProps}
      className="relative flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-3 rounded-xl bg-popover p-4 text-popover-foreground shadow-raised ring-1 ring-foreground/10"
    >
      <div className="pr-8">
        {step.title && <h2 className="text-sm font-semibold text-balance">{step.title}</h2>}
        <p className="mt-1 text-[0.8125rem] text-muted-foreground text-pretty">{step.content}</p>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="absolute top-2.5 right-2.5 text-muted-foreground max-md:size-11"
        aria-label={t.close}
        title={t.close}
        onClick={skipProps.onClick}
      >
        <X />
      </Button>
      <div className="flex items-center gap-2">
        <span className="mr-auto text-xs text-muted-foreground tabular-nums">{fill(t.progress, { index: index + 1, size })}</span>
        {index > 0 && <Button variant="ghost" size="sm" className="max-md:h-11" onClick={backProps.onClick}>{t.back}</Button>}
        <Button variant="primary" size="sm" className="max-md:h-11" onClick={primaryProps.onClick}>{isLastStep ? t.last : t.next}</Button>
      </div>
      <button type="button" className="self-start text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:underline" onClick={stopAll}>
        {t.stop}
      </button>
    </div>
  )
}
