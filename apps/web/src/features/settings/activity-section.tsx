import { useMemo, useState } from "react"
import { History, RefreshCw } from "lucide-react"
import { getSellers, useData } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { SellerDot } from "@/components/domain/seller-avatar"
import { timeAgo } from "@/lib/format"
import copy from "./copy.json"
import { SelectField } from "./setting-controls"
import { UserAvatar } from "./users-section"
import type { Config } from "./use-config"

const t = copy.activity
const ALL = "all"
const SYSTEM = "system"

/** Quién avisó, ignoró, tomó o cambió algo, y cuándo. */
export function ActivitySection({ config }: { config: Config }) {
  const sellers = useData(getSellers)
  const { activity, users, knownUsers } = config
  const [by, setBy] = useState(ALL)

  const entries = useMemo(
    () => [...activity].sort((a, b) => a.minutesAgo - b.minutesAgo).filter(e => by === ALL || e.by === by),
    [activity, by],
  )
  const options = [{ value: ALL, label: t.all }, ...users.map(u => ({ value: u.id, label: u.name })), { value: SYSTEM, label: t.system }]
  const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

  return (
    <ContentCard
      title={t.title}
      description={t.description}
      bodyClassName="max-h-[32rem]"
      headerAction={<SelectField label={t.filter} value={by} options={options} onChange={setBy} className="w-44 sm:w-48" />}
    >
      {entries.length ? (
        <ul className="flex flex-col divide-y">
          {entries.map((e, i) => {
            const person = e.by === SYSTEM ? null : knownUsers.get(e.by)
            const seller = e.sellerId ? sellers.find(s => s.id === e.sellerId) : undefined
            return (
              <li key={`${e.minutesAgo}-${i}`} className="flex items-start gap-3 py-3 first:pt-1">
                {person ? (
                  <UserAvatar name={person.name} />
                ) : (
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground" aria-hidden="true"><RefreshCw className="size-4" /></span>
                )}
                <p className="min-w-0 flex-1 text-sm text-pretty">
                  <b className="font-medium">{person?.name ?? t.system}</b> {lowerFirst(e.text)}
                  {seller && (
                    <span className="ml-1.5 inline-flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
                      · <SellerDot seller={seller} />{seller.name}
                    </span>
                  )}
                </p>
                <time className="shrink-0 text-[0.8125rem] text-muted-foreground">{timeAgo(e.minutesAgo)}</time>
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState
          size="sm"
          icon={History}
          title={t.empty.title}
          description={by === ALL ? t.empty.description : t.empty.filtered}
          action={by === ALL ? undefined : { label: t.empty.clear, onClick: () => setBy(ALL) }}
        />
      )}
    </ContentCard>
  )
}
