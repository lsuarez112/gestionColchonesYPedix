import { useState } from "react"
import { ExternalLink, Store } from "lucide-react"
import type { Seller } from "@/api/types"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { fill } from "./sellers-data"

/** Tienda embebida (tab opcional): no se pide a Pedix hasta que el usuario la carga. */
export function StoreTab({ seller }: { seller: Seller }) {
  const t = copy.store
  const [loaded, setLoaded] = useState(false)
  const [mobile, setMobile] = useState(false)

  return (
    <div className="flex flex-col gap-3">
      <ContentCard
        title={t.title}
        description={seller.storeUrl.replace("https://", "")}
        bodyClassName="max-h-none"
        headerAction={
          <ToggleGroup variant="outline" spacing={0} size="sm" value={[mobile ? "mobile" : "desktop"]} onValueChange={v => { if (v[0]) setMobile(v[0] === "mobile") }} aria-label={t.sizeLabel}>
            <ToggleGroupItem value="desktop">{t.desktop}</ToggleGroupItem>
            <ToggleGroupItem value="mobile">{t.mobile}</ToggleGroupItem>
          </ToggleGroup>
        }
        actions={
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={seller.storeUrl} target="_blank" rel="noopener noreferrer" />}>
            {t.openApart}
            <ExternalLink data-icon="inline-end" />
          </Button>
        }
      >
        {loaded ? (
          <div className={cn("mx-auto h-[32rem] w-full overflow-hidden rounded-lg ring-1 ring-foreground/10", mobile && "max-w-[390px]")}>
            <iframe src={seller.storeUrl} title={fill(t.frameTitle, { name: seller.name })} loading="lazy" className="size-full bg-background" />
          </div>
        ) : (
          <EmptyState
            size="sm"
            icon={Store}
            title={t.placeholderTitle}
            description={t.placeholderDescription}
            action={{ label: t.load, onClick: () => setLoaded(true) }}
          />
        )}
      </ContentCard>
      <p className="text-[0.8125rem] text-muted-foreground text-pretty">{t.note}</p>
    </div>
  )
}
