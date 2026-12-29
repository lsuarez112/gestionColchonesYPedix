import { useState } from "react"
import { Check, Copy } from "lucide-react"
import { AnimatePresence, m } from "motion/react"
import { Button } from "@/components/ui/button"
import { toast } from "@/lib/toast"

/** Copia y lo dice en el mismo botón: el ícono pasa a un tilde por un momento. `failed`: el aviso si el navegador no deja. */
export function CopyButton({ text, label, done, failed, variant }: { text: string; label: string; done: string; failed: string; variant: "primary" | "outline" }) {
  const [copied, setCopied] = useState(false)
  const copyNow = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(failed)
    }
  }
  return (
    <Button variant={variant} onClick={() => void copyNow()} aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span key={copied ? "done" : "copy"} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ duration: 0.15 }} className="grid">
          {copied ? <Check /> : <Copy />}
        </m.span>
      </AnimatePresence>
      {copied ? done : label}
    </Button>
  )
}
