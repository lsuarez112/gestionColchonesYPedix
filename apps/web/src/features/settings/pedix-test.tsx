// Pedidos de prueba: el mismo mensaje que mandaría Pedix, por el mismo camino, sin esperar a que esté conectado.
import { useState } from "react"
import { Link } from "react-router"
import { FlaskConical, Minus, Plus, Trash2 } from "lucide-react"
import { getProducts, mutate, type PedixSimulation, type Product, type ProductVariant, type Seller, useData } from "@/api"
import { ContentCard } from "@/components/domain/content-card"
import { Choice, FormField } from "@/components/domain/form-fields"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ProductPicker } from "@/features/orders/product-picker"
import { fill } from "@/lib/format"
import { toast } from "@/lib/toast"
import copy from "./copy.json"
import { FormDialog, SwitchField } from "./form-dialog"

const t = copy.pedix.test
/** La misma que apps/api/src/modules/pedix/types.ts: la cuenta de prueba que no es de nadie. */
const NO_OWNER = "cuenta-de-prueba"

interface Line { product: Product; variant?: ProductVariant; quantity: number }
const keyOf = (l: Pick<Line, "product" | "variant">) => `${l.product.sku}:${l.variant?.id ?? ""}`

/** Un pedido con la forma de los de Pedix (`afterData`). */
function buildOrder(establishmentId: string, lines: Line[], unknown: boolean) {
  const cartItems = [
    ...lines.map(({ product, variant, quantity }, i) => ({
      id: `item-${i + 1}`,
      productId: product.sku,
      productName: product.name,
      price: variant?.price ?? product.price ?? 0,
      qty: quantity,
      details: "",
      observations: "",
      selectedOptions: [],
      selectedPresentation: variant ? { option: { id: "presentaciones" }, items: [{ id: String(variant.id), name: variant.name, price: variant.price ?? product.price ?? 0, quantity: 1 }] } : null,
    })),
    ...(unknown ? [{ id: "item-x", productId: "codigo-solo-de-pedix", productName: t.unknownName, price: 1000, qty: 1, details: "", observations: "", selectedOptions: [], selectedPresentation: null }] : []),
  ]
  const totalAmount = cartItems.reduce((n, i) => n + i.price * i.qty, 0)
  const deliveryCost = 5000
  return {
    // Uno distinto cada vez: repetir el número es repetir el pedido.
    id: Date.now().toString().slice(-8),
    created: new Date().toISOString(),
    establishmentId,
    totalAmount,
    deliveryCost,
    finalAmount: totalAmount + deliveryCost,
    status: "new",
    paymentMethod: "MERCADOPAGO_LINK",
    paymentStatus: "PENDING",
    paidAmount: 0,
    isDelivery: true,
    coupon: { discount: 0 },
    observations: "Pedido de prueba, no entregar",
    personalInformation: { name: "Cliente de prueba", phone: "5493510000000", address: "Calle Falsa 123" },
    cartItems,
  }
}

export function PedixTestCard({ sellers }: { sellers: Seller[] }) {
  const [open, setOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const clear = async () => {
    setClearing(true)
    try {
      const { deleted, kept } = await mutate<{ deleted: number; kept: number }>("POST", "/pedix/simulate/clear")
      toast.success(deleted ? fill(t.cleared[deleted === 1 ? 0 : 1], { count: deleted }) : t.clearedNone, kept ? { description: fill(t.kept, { count: kept }) } : undefined)
    } catch (e) {
      toast.error((e as Error).message)
    }
    setClearing(false)
  }

  return (
    <ContentCard title={t.title} description={t.description} bodyClassName="max-h-none">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="primary" className="max-md:h-11" onClick={() => setOpen(true)}><FlaskConical data-icon="inline-start" />{t.open}</Button>
        <Button variant="outline" className="max-md:h-11" disabled={clearing} onClick={clear}><Trash2 data-icon="inline-start" />{t.clear}</Button>
      </div>
      {open && <TestDialog sellers={sellers} onClosed={() => setOpen(false)} />}
    </ContentCard>
  )
}

function TestDialog({ sellers, onClosed }: { sellers: Seller[]; onClosed: () => void }) {
  const products = useData(getProducts)
  const accounts = sellers.filter(s => s.active && s.pedixEstablishmentId)
  const [mode, setMode] = useState<"build" | "paste">("build")
  const [account, setAccount] = useState(accounts[0]?.pedixEstablishmentId ?? NO_OWNER)
  const [lines, setLines] = useState<Line[]>([])
  const [unknown, setUnknown] = useState(false)
  const [text, setText] = useState("")
  const [result, setResult] = useState<PedixSimulation | null>(null)

  const add = (product: Product, variant?: ProductVariant) => {
    const key = keyOf({ product, variant })
    const before = lines.find(l => keyOf(l) === key)?.quantity ?? 0
    setLines(list => (list.some(l => keyOf(l) === key) ? list.map(l => (keyOf(l) === key ? { ...l, quantity: l.quantity + 1 } : l)) : [...list, { product, variant, quantity: 1 }]))
    return before + 1
  }
  const change = (line: Line, by: number) =>
    setLines(list => list.flatMap(l => (l !== line ? [l] : l.quantity + by > 0 ? [{ ...l, quantity: l.quantity + by }] : [])))

  const changeMode = (next: "build" | "paste") => {
    // Lo armado queda a la vista como mensaje, para verlo o tocarlo.
    if (next === "paste" && !text.trim()) setText(JSON.stringify(buildOrder(account, lines, unknown), null, 2))
    setMode(next)
  }

  const send = async () => {
    setResult(null)
    let body: unknown
    if (mode === "paste") {
      try {
        body = JSON.parse(text)
      } catch {
        throw new Error(t.badJson)
      }
    } else {
      if (!lines.length && !unknown) throw new Error(t.noProducts)
      body = buildOrder(account, lines, unknown)
    }
    setResult(await mutate<PedixSimulation>("POST", "/pedix/simulate", body))
    return true // queda abierto, con el resultado
  }

  return (
    <FormDialog wide title={t.dialogTitle} submitLabel={t.send} cancelLabel={copy.users.dialog.close} onSubmit={send} onClosed={onClosed}>
      {result && <Result result={result} />}
      <ToggleGroup variant="outline" spacing={0} aria-label={t.mode} value={[mode]} onValueChange={v => { if (v[0]) changeMode(v[0] as typeof mode) }} className="w-full">
        <ToggleGroupItem value="build" className="h-11 flex-1 sm:h-9">{t.build}</ToggleGroupItem>
        <ToggleGroupItem value="paste" className="h-11 flex-1 sm:h-9">{t.paste}</ToggleGroupItem>
      </ToggleGroup>

      {mode === "paste" ? (
        <FormField id="test-message" label={t.message} hint={t.messageHint}>
          <Textarea id="test-message" className="h-72 field-sizing-fixed font-mono text-xs" value={text} onChange={e => setText(e.target.value)} spellCheck={false} autoCapitalize="none" autoComplete="off" />
        </FormField>
      ) : (
        <>
          <FormField id="test-account" label={t.account} hint={accounts.length ? undefined : t.noAccounts}>
            <Choice
              id="test-account"
              className="h-11 w-full sm:h-9"
              value={account}
              onChange={setAccount}
              options={[...accounts.map(s => ({ value: s.pedixEstablishmentId!, label: s.name })), { value: NO_OWNER, label: t.noOwner }]}
            />
          </FormField>
          <div role="group" aria-label={t.products} className="flex flex-col gap-2">
            <p className="text-[0.8125rem] font-medium">{t.products}</p>
            <ProductPicker products={products.filter(p => p.active)} available={() => null} invalid={false} onAdd={add} />
            {lines.length > 0 && (
              <ul className="divide-y rounded-lg ring-1 ring-foreground/10">
                {lines.map(line => {
                  const name = [line.product.name, line.variant?.name].filter(Boolean).join(" · ")
                  return (
                    <li key={keyOf(line)} className="flex items-center gap-2 py-1.5 pr-1.5 pl-3 text-sm">
                      <span className="min-w-0 flex-1 break-words">{name}</span>
                      <Button type="button" variant="ghost" size="icon" className="max-md:size-11" aria-label={fill(t.less, { name })} onClick={() => change(line, -1)}>{line.quantity > 1 ? <Minus /> : <Trash2 />}</Button>
                      <span className="w-6 text-center tabular-nums">{line.quantity}</span>
                      <Button type="button" variant="ghost" size="icon" className="max-md:size-11" aria-label={fill(t.more, { name })} onClick={() => change(line, 1)}><Plus /></Button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <SwitchField label={t.unknown} hint={t.unknownHint} checked={unknown} onCheckedChange={setUnknown} />
        </>
      )}
    </FormDialog>
  )
}

function Result({ result }: { result: PedixSimulation }) {
  const gestor = result.result === "failed" ? null : result.gestor
  const created = gestor && "number" in gestor ? gestor.number : null
  return (
    <div role="status" className={`flex flex-col gap-1.5 rounded-lg px-3 py-2.5 text-sm ${created ? "bg-accept-soft text-accept-ink" : "bg-warning-soft text-warning-ink"}`}>
      <p className="font-medium">{result.message}</p>
      {result.result === "failed" && <p>{fill(t.error, { error: result.error })}</p>}
      {gestor?.status === "unresolved" && <ul className="list-disc pl-5">{gestor.problems.map(p => <li key={p}>{p}</li>)}</ul>}
      {created && <Link className="font-medium underline underline-offset-2" to={`/pedidos?pedido=${encodeURIComponent(created)}`}>{fill(t.seeOrder, { number: created })}</Link>}
      {gestor?.status === "unresolved" && <Link className="font-medium underline underline-offset-2" to="/pedidos">{t.seeInbox}</Link>}
    </div>
  )
}
