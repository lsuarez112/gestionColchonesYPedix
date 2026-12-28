import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { RouterProvider } from "react-router"
import { domAnimation, LazyMotion, MotionConfig } from "motion/react"
import { router } from "@/app/router"
import { ThemeProvider } from "@/components/theme-provider"
import { Notifications } from "@/components/layout/notifications"
import { TooltipProvider } from "@/components/ui/tooltip"
import { toast } from "@/lib/toast"
import { registerSW } from "virtual:pwa-register"
import "./index.css"

const updateApp = registerSW({
  // Instalada, la app queda abierta días: sin preguntar, no se enteraría de una versión nueva.
  onRegisteredSW: (_url, registration) => {
    if (!registration) return
    const check = () => { if (!document.hidden) registration.update().catch(() => {}) }
    document.addEventListener("visibilitychange", check)
    window.setInterval(check, 30 * 60_000)
  },
  onNeedRefresh: () => toast("Hay una versión nueva", { duration: 864e5, action: { label: "Actualizar", onClick: () => void updateApp(true) } }),
})

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* La clave del tema la lee también el script de index.html, para pintar sin parpadeo */}
    <ThemeProvider storageKey="gestor:tema">
      <MotionConfig reducedMotion="user">
        <LazyMotion features={domAnimation}>
          <TooltipProvider>
            <RouterProvider router={router} />
            <Notifications />
          </TooltipProvider>
        </LazyMotion>
      </MotionConfig>
    </ThemeProvider>
  </StrictMode>,
)
