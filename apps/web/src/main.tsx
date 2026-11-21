import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { RouterProvider } from "react-router"
import { domAnimation, LazyMotion, MotionConfig } from "motion/react"
import { router } from "@/app/router"
import { ThemeProvider } from "@/components/theme-provider"
import { Notifications } from "@/components/layout/notifications"
import { TooltipProvider } from "@/components/ui/tooltip"
import "./index.css"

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
