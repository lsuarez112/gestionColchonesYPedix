// El código es del artículo, no de la variante: después de leerlo se toca cuál es.
import type { Product } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { Button } from "@/components/ui/button"
import { fill } from "@/lib/format"
import { stockOf, type VariantChoice } from "@/lib/stock"
import copy from "./copy.json"
import { CloseButton } from "./parts"

const t = copy.variant

export function VariantPicker({ product, choices, storeId, onPick, onClose }: {
  product: Product
  choices: VariantChoice[]
  storeId: string
  onPick: (choice: VariantChoice) => void
  onClose: () => void
}) {
  return (
    <ContentCard title={<span className="text-base">{t.title}</span>} description={product.name} headerAction={<CloseButton onClick={onClose} />} bodyClassName="max-h-none">
      <ul className="flex flex-col gap-2">
        {choices.map(choice => (
          <li key={choice.id}>
            <Button variant="secondary" className="h-auto min-h-12 w-full justify-between gap-3 px-3.5 text-left whitespace-normal" onClick={() => onPick(choice)}>
              <span className="min-w-0 wrap-anywhere">{choice.name || t.none}</span>
              <span className="shrink-0 font-normal text-muted-foreground tabular-nums">{fill(copy.draft.available, { n: stockOf(product, storeId, choice.id).available })}</span>
            </Button>
          </li>
        ))}
      </ul>
    </ContentCard>
  )
}
