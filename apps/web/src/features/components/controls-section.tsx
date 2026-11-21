import { getSellers, useData } from "@/api"
import { Section } from "@/components/domain/page-header"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { SmoothTab } from "@/components/kokonutui/smooth-tab"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import copy from "./copy.json"

export function ControlsSection() {
  const c = copy.controls
  const sellers = useData(getSellers)
  const items = [{ value: "all", label: c.allSellers }, ...sellers.map(s => ({ value: s.id, label: s.name }))]

  return (
    <Section title={c.title} description={c.description}>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="demo-search">{c.searchLabel}</FieldLabel>
              <Input id="demo-search" placeholder={c.searchPlaceholder} />
              <FieldDescription>{c.searchHint}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel>{c.sellerLabel}</FieldLabel>
              <Select items={items} defaultValue="all">
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {items.map(i => (
                    <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="demo-note">{c.messageLabel}</FieldLabel>
              <Textarea id="demo-note" placeholder={c.messagePlaceholder} />
            </Field>
          </FieldGroup>
        </Card>

        <Card className="p-5">
          <FieldGroup>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="demo-switch">{c.switchLabel}</FieldLabel>
                <FieldDescription>{c.switchHint}</FieldDescription>
              </FieldContent>
              <Switch id="demo-switch" defaultChecked />
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="demo-check" />
              <FieldLabel htmlFor="demo-check" className="font-normal">{c.checkboxLabel}</FieldLabel>
            </Field>
            <Field>
              <FieldLabel>{c.periodLabel}</FieldLabel>
              <ToggleGroup variant="outline" spacing={0} defaultValue={["d7"]} aria-label={c.periodLabel}>
                <ToggleGroupItem value="today">{c.periods.today}</ToggleGroupItem>
                <ToggleGroupItem value="d7">{c.periods.d7}</ToggleGroupItem>
                <ToggleGroupItem value="d30">{c.periods.d30}</ToggleGroupItem>
              </ToggleGroup>
            </Field>
            <SmoothTab
              label={c.tabsLabel}
              defaultValue="summary"
              items={(["summary", "orders", "catalog"] as const).map(id => ({
                id,
                title: c.tabs[id],
                content: <p className="text-[0.8125rem] text-muted-foreground">{c.tabsContent[id]}</p>,
              }))}
            />
          </FieldGroup>
        </Card>
      </div>
    </Section>
  )
}
