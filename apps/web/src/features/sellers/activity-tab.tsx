import { History, RefreshCw } from "lucide-react"
import type { Account, Seller } from "@/api/types"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { initials, timeAgo } from "@/lib/format"
import copy from "./copy.json"
import { fill } from "./sellers-data"

/** Quién avisó, ignoró o cambió algo en esta tienda, y cuándo. */
export function ActivityTab({ seller, account }: { seller: Seller; account: Account }) {
  const t = copy.activity
  const users = new Map(account.users.map(u => [u.id, u.name]))
  const items = account.activity.filter(a => a.sellerId === seller.id).sort((a, b) => a.minutesAgo - b.minutesAgo)

  return (
    <ContentCard title={fill(t.title, { name: seller.name })} description={t.description} bodyClassName="max-h-none">
      {items.length ? (
        <ul className="flex flex-col divide-y">
          {items.map(item => {
            const system = item.by === "system"
            const name = system ? t.system : (users.get(item.by) ?? item.by)
            return (
              <li key={`${item.by}-${item.minutesAgo}`} className="flex items-start gap-3 py-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground" aria-hidden="true">
                  {system ? <RefreshCw className="size-4" /> : initials(name)}
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <b className="font-medium">{name}</b> {item.text.charAt(0).toLowerCase() + item.text.slice(1)}
                </span>
                <time className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{timeAgo(item.minutesAgo)}</time>
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState size="sm" icon={History} title={t.emptyTitle} description={t.emptyDescription} />
      )}
    </ContentCard>
  )
}
