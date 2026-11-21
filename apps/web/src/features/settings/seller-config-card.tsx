import { useRef, type CSSProperties } from "react"
import { Check, ImageUp, Trash2 } from "lucide-react"
import { ContentCard } from "@/components/domain/content-card"
import { EmptyState } from "@/components/domain/empty-state"
import { SellerAvatar, sellerColor } from "@/components/domain/seller-avatar"
import { ConnectionBadge } from "@/components/domain/status-badges"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import labels from "@/data/labels.json"
import { formatLastRead, formatPhone, timeAgo } from "@/lib/format"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import copy from "./copy.json"
import { readLogo } from "./logo"
import { fill, type LocalSeller } from "./use-config"

const t = copy.sellers
const SERIES = [1, 2, 3, 4, 5]

const withColor = (seller: Pick<LocalSeller, "series">) => ({ "--c": sellerColor(seller) }) as CSSProperties

/** Iniciales o, si cargó uno, el logo; siempre con el borde del color del vendedor. */
function SellerMark({ seller }: { seller: LocalSeller }) {
  if (!seller.logo) return <SellerAvatar seller={seller} />
  return (
    <img
      src={seller.logo}
      alt={fill(t.logoAlt, { name: seller.name })}
      className="size-9 shrink-0 rounded-lg border-2 border-(--c) bg-background object-contain"
      style={withColor(seller)}
    />
  )
}

interface Props {
  seller: LocalSeller
  /** Vendedores de la cuenta, para saber qué colores ya están en uso. */
  all: LocalSeller[]
  onColor: (series: number) => void
  onLogo: (logo: string | null) => void
  onPhone: (phone: string) => void
  onChangeKey: () => void
  onRemove: () => void
}

export function SellerConfigCard({ seller, all, onColor, onLogo, onPhone, onChangeKey, onRemove }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const ok = seller.connection === "ok"

  const pickLogo = async (file: File | undefined) => {
    if (!file) return
    try {
      onLogo(await readLogo(file))
    } catch {
      toast.error(t.logoError)
    }
  }

  const testConnection = () =>
    ok
      ? toast.success(fill(t.testOk, { name: seller.name }))
      : toast.error(fill(t.testError, { name: seller.name, reason: labels.offlineReason.toLowerCase() }))

  const commitPhone = (input: HTMLInputElement) => {
    const digits = input.value.replace(/\D/g, "")
    if (digits.length < 10) {
      input.value = formatPhone(seller.phone)
      toast.error(t.phoneInvalid)
      return
    }
    onPhone(digits)
  }

  return (
    <ContentCard
      title={
        <span className="flex min-w-0 items-center gap-3">
          <SellerMark seller={seller} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold">{seller.name}</span>
            <span className="truncate text-[0.8125rem] font-normal text-muted-foreground">{seller.zone}</span>
          </span>
        </span>
      }
      headerAction={<ConnectionBadge seller={seller} />}
      bodyClassName="max-h-none"
      actions={
        <Button variant="delete-soft" size="sm" onClick={onRemove}>
          <Trash2 data-icon="inline-start" />
          {t.remove}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="min-w-0 flex-1 text-[0.8125rem] text-muted-foreground">
            {ok
              ? fill(t.readOk, { when: timeAgo(seller.minutesSinceRead) })
              : fill(t.readError, { reason: labels.offlineReason, when: formatLastRead(seller.minutesSinceRead) })}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={testConnection}>{t.test}</Button>
            <Button variant="outline" size="sm" onClick={onChangeKey}>{t.changeKey}</Button>
          </div>
        </div>

        <Field>
          <FieldLabel id={`color-${seller.id}`}>{t.color}</FieldLabel>
          <div role="group" aria-labelledby={`color-${seller.id}`} className="flex flex-wrap gap-2">
            {SERIES.map(n => {
              const owner = all.find(s => s.id !== seller.id && s.series === n)
              const selected = seller.series === n
              return (
                <button
                  key={n}
                  type="button"
                  disabled={!!owner}
                  aria-pressed={selected}
                  aria-label={`${fill(t.colorLabel, { name: seller.name })} ${n}${owner ? `. ${fill(t.colorTaken, { name: owner.name })}` : ""}`}
                  title={owner ? fill(t.colorTaken, { name: owner.name }) : undefined}
                  onClick={() => onColor(n)}
                  style={withColor({ series: n })}
                  className={cn(
                    "grid size-7 place-items-center rounded-full bg-(--c) text-background outline-offset-2 transition-shadow focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-30",
                    selected && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
                  )}
                >
                  {selected && <Check className="size-4" />}
                </button>
              )
            })}
          </div>
        </Field>

        <Field>
          <FieldLabel>{t.logo}</FieldLabel>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { void pickLogo(e.target.files?.[0]); e.target.value = "" }} />
          {seller.logo ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <ImageUp data-icon="inline-start" />
                {t.logoChange}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onLogo(null)}>{t.logoRemove}</Button>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed">
              <EmptyState
                size="sm"
                icon={ImageUp}
                title={t.logoEmpty.title}
                description={t.logoEmpty.description}
                action={{ label: t.logoUpload, icon: ImageUp, onClick: () => fileRef.current?.click() }}
              />
            </div>
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor={`phone-${seller.id}`}>{t.phone}</FieldLabel>
          {/* Se vuelve a montar si el número cambia desde afuera (Deshacer). */}
          <Input
            key={seller.phone}
            id={`phone-${seller.id}`}
            type="tel"
            inputMode="tel"
            defaultValue={formatPhone(seller.phone)}
            aria-label={fill(t.phoneLabel, { name: seller.name })}
            onBlur={e => commitPhone(e.currentTarget)}
            onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur() }}
          />
        </Field>
      </div>
    </ContentCard>
  )
}
