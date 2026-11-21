import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import copy from "./copy.json"

export interface ConfirmContent {
  title: string
  description: string
  confirm: string
}

/** Confirmación de una acción destructiva (botón `delete`). `content` null = cerrado. */
export function ConfirmDialog({ content, onConfirm, onClose }: { content: ConfirmContent | null; onConfirm: () => void; onClose: () => void }) {
  // Se conserva el último texto para que no desaparezca durante la animación de cierre.
  const [last, setLast] = useState<ConfirmContent | null>(null)
  if (content && last !== content) setLast(content)
  const shown = content ?? last

  return (
    <Dialog open={!!content} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        {shown && (
          <>
            <DialogHeader>
              <DialogTitle>{shown.title}</DialogTitle>
              <DialogDescription>{shown.description}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button variant="neutral" />}>{copy.cancel}</DialogClose>
              <Button variant="delete" onClick={() => { onConfirm(); onClose() }}>{shown.confirm}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
