import { ArrowUpRight, Ban, Check, Clock, Send, UserRound } from "lucide-react"
import type { ReactNode } from "react"
import { Section } from "@/components/domain/page-header"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import copy from "./copy.json"

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

export function ButtonsSection() {
  const b = copy.buttons
  const l = b.labels
  return (
    <Section title={b.title} description={b.description}>
      <Card className="gap-6 p-5">
        <Group title={b.intent}>
          <Button variant="primary">{l.primary}</Button>
          <Button variant="accept"><Send data-icon="inline-start" />{l.accept}</Button>
          <Button variant="reject"><Clock data-icon="inline-start" />{l.reject}</Button>
          <Button variant="delete"><Ban data-icon="inline-start" />{l.delete}</Button>
          <Button variant="edit"><UserRound data-icon="inline-start" />{l.edit}</Button>
          <Button variant="warning">{l.warning}</Button>
          <Button variant="neutral">{l.neutral}</Button>
        </Group>
        <Group title={b.soft}>
          <Button variant="accept-soft">{l.acceptSoft}</Button>
          <Button variant="reject-soft">{l.rejectSoft}</Button>
          <Button variant="delete-soft">{l.deleteSoft}</Button>
          <Button variant="edit-soft">{l.editSoft}</Button>
          <Button variant="warning-soft">{l.warningSoft}</Button>
        </Group>
        <Group title={b.neutralStyles}>
          <Button variant="default">{l.primary}</Button>
          <Button variant="outline">{l.outline}</Button>
          <Button variant="secondary">{l.secondary}</Button>
          <Button variant="ghost">{l.ghost}</Button>
          <Button variant="link">{l.link}</Button>
        </Group>
        <Group title={b.sizes}>
          <Button variant="accept" size="xs">{b.sizeNames.xs}</Button>
          <Button variant="accept" size="sm">{b.sizeNames.sm}</Button>
          <Button variant="accept" size="default">{b.sizeNames.default}</Button>
          <Button variant="accept" size="lg">{b.sizeNames.lg}</Button>
          <Button variant="outline" size="icon" aria-label={l.iconLabel}><ArrowUpRight /></Button>
        </Group>
        <Group title={b.states}>
          <Button variant="outline">{l.link}<ArrowUpRight data-icon="inline-end" /></Button>
          <Button variant="accept"><Check data-icon="inline-start" />{l.acceptSoft}</Button>
          <Button variant="accept" disabled>{l.disabled}</Button>
          <Button variant="outline" disabled>{l.outline}</Button>
        </Group>
      </Card>
    </Section>
  )
}
