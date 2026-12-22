import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { CircleCheck, CircleX, Info, TriangleAlert, Bell } from "lucide-react"
import NotificationStack, { type StackNotification } from "@/components/kokonutui/notification-stack"
import { dismissToast, pauseToasts, useToasts, type ToastTone } from "@/lib/toast"
import { timeAgo } from "@/lib/format"
import { cn } from "@/lib/utils"

// Icono y color por tono: el color solo acompaña al icono, nunca va solo.
const TONE: Record<ToastTone, { icon: typeof Info; className: string; app: string }> = {
  neutral: { icon: Bell, className: "bg-muted text-foreground", app: "Aviso" },
  success: { icon: CircleCheck, className: "bg-accept-soft text-accept-ink", app: "Listo" },
  error: { icon: CircleX, className: "bg-delete-soft text-delete-ink", app: "Error" },
  warning: { icon: TriangleAlert, className: "bg-warning-soft text-warning-ink", app: "Atención" },
  info: { icon: Info, className: "bg-edit-soft text-edit-ink", app: "Info" },
}

function ToneIcon({ tone }: { tone: ToastTone }): ReactNode {
  const { icon: Icon, className } = TONE[tone]
  return (
    <span className={cn("flex size-8 items-center justify-center rounded-lg", className)}>
      <Icon className="size-4" />
    </span>
  )
}

/**
 * Avisos de lo que acaba de pasar, con la pila de KokonutUI. Escritorio: abajo a la derecha.
 * Teléfono: centrados abajo, por encima de la barra inferior. Se cierran solos salvo con la pila abierta.
 */
export function Notifications() {
  const toasts = useToasts()
  // La hora se refresca cada 30 s para que "recién" pase a "hace 1 min".
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const items = useMemo<StackNotification[]>(
    () =>
      toasts.map(t => ({
        id: t.id,
        app: TONE[t.tone].app,
        title: t.title,
        body: t.description,
        time: timeAgo(Math.max(0, now - t.createdAt) / 6e4),
        icon: <ToneIcon tone={t.tone} />,
        action: t.action,
      })),
    [toasts, now],
  )
  const onExpandedChange = useCallback((open: boolean) => pauseToasts(open), [])

  return (
    // Por encima de los diálogos (z-50): el aviso de lo que se hizo adentro tiene que verse y poder tocarse.
    <div
      aria-live="polite"
      data-toasts=""
      className={cn(
        "pointer-events-none fixed inset-x-4 z-60 flex justify-center",
        "bottom-[calc(4.75rem+env(safe-area-inset-bottom))]",
        "md:inset-x-auto md:right-4 md:bottom-4 md:w-sm md:justify-end",
      )}
    >
      <NotificationStack
        notifications={items}
        onDismiss={dismissToast}
        onExpandedChange={onExpandedChange}
        hideWhenEmpty
        className="pointer-events-auto w-full max-w-sm"
      />
    </div>
  )
}
