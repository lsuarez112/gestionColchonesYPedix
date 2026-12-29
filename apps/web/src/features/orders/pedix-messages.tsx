// Lo que mandó Pedix, entero y sin interpretar: para ver los campos que el gestor no usa, y copiarlo.
import { useEffect, useState, useSyncExternalStore } from "react"
import { currentVersion, type PedixMessage, request, useDataVersion } from "@/api"
import { CopyButton } from "@/components/domain/copy-button"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { PanelDialog, PanelHeader } from "@/features/stock/panel-dialog"
import { createDetailCache } from "@/lib/detail-cache"
import { fill, formatDayMonth, formatTime } from "@/lib/format"
import copy from "./copy.json"

const t = copy.pedix.json

/** De qué se piden los mensajes: un pedido del gestor, uno por resolver o un mensaje que no se pudo leer. */
export type PedixSource = `${"order" | "inbox" | "event"}=${number}`

const cache = createDetailCache<PedixSource, PedixMessage[]>(source => request("GET", `/pedix/messages?${source}`), currentVersion)

const messageLabel = (m: PedixMessage) =>
  fill(t.message, { type: t.types[m.eventType as keyof typeof t.types] ?? m.eventType ?? t.unknownType, date: formatDayMonth(m.receivedAt), time: formatTime(m.receivedAt) })

/** Mide lo mismo cargando, con error o con datos. */
export function PedixMessages({ source }: { source: PedixSource }) {
  const version = useDataVersion()
  const { value: messages, failed } = useSyncExternalStore(cache.subscribe, () => cache.get(source)) ?? {}
  useEffect(() => cache.load(source), [source, version])
  const [selected, setSelected] = useState<string>()
  const message = messages?.find(m => String(m.id) === selected) ?? messages?.[0]
  const items = Object.fromEntries((messages ?? []).map(m => [String(m.id), messageLabel(m)]))

  return (
    <div className="flex h-[min(34rem,70dvh)] min-h-0 flex-col gap-3 px-4 py-4 text-sm sm:px-5">
      {message ? (
        <>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
            {messages!.length > 1 ? (
              <Select items={items} value={String(message.id)} onValueChange={value => setSelected(value ?? undefined)}>
                <SelectTrigger aria-label={t.which} className="h-11 min-w-0 flex-1 sm:flex-none md:h-9"><SelectValue /></SelectTrigger>
                <SelectContent>{messages!.map(m => <SelectItem key={m.id} value={String(m.id)}>{messageLabel(m)}</SelectItem>)}</SelectContent>
              </Select>
            ) : <span className="text-muted-foreground">{messageLabel(message)}</span>}
            <CopyButton variant="primary" text={message.json} label={t.copy} done={t.copied} failed={t.copyFailed} />
          </div>
          {message.error && <p className="rounded-lg bg-warning-soft px-3 py-2 text-[0.8125rem] text-warning-ink">{fill(t.error, { error: message.error })}</p>}
          {/* Con foco: se recorre con las flechas y Ctrl+A queda a mano. */}
          <pre tabIndex={0} aria-label={t.title} className="min-h-0 flex-1 overflow-auto overscroll-contain rounded-lg bg-muted/60 p-3 font-mono text-xs leading-relaxed outline-none select-text focus-visible:ring-3 focus-visible:ring-ring/50">{message.json}</pre>
        </>
      ) : failed ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-muted-foreground">
          {t.failed}
          <Button variant="outline" className="h-11 text-foreground" onClick={() => cache.load(source)}>{t.retry}</Button>
        </div>
      ) : (
        <div role="status" aria-label={t.loading} className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="flex min-h-11 items-center justify-between"><Skeleton className="h-4 w-44" /><Skeleton className="h-9 w-32" /></div>
          <Skeleton className="flex-1" />
        </div>
      )}
    </div>
  )
}

/** En su propia modal, para lo que todavía no es un pedido del gestor. */
export function PedixMessagesDialog({ source, onClosed }: { source: PedixSource; onClosed: () => void }) {
  const [open, setOpen] = useState(true)
  return (
    <PanelDialog wide onClose={() => setOpen(false)} onClosed={onClosed}>
      {open && <><PanelHeader title={t.title} description={t.description} /><PedixMessages source={source} /></>}
    </PanelDialog>
  )
}
