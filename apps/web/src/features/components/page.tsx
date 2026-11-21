import { PageHeader } from "@/components/domain/page-header"
import { BadgesSection } from "./badges-section"
import { ButtonsSection } from "./buttons-section"
import { ChartsSection } from "./charts-section"
import { ColorSection } from "./color-section"
import { ControlsSection } from "./controls-section"
import copy from "./copy.json"
import { IndicatorsSection } from "./indicators-section"
import { NoticesSection } from "./notices-section"
import { OverlaysSection } from "./overlays-section"
import { TypographySection } from "./typography-section"

/** Referencia del sistema de diseño: solo existe en la maqueta. */
export default function Page() {
  return (
    <div>
      <PageHeader title={copy.header.title} description={copy.header.description} />
      <div className="flex flex-col">
        <ColorSection />
        <TypographySection />
        <ButtonsSection />
        <BadgesSection />
        <ControlsSection />
        <NoticesSection />
        <OverlaysSection />
        <IndicatorsSection />
        <ChartsSection />
      </div>
    </div>
  )
}
