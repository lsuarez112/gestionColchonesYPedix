import { Link } from "react-router"
import { TriangleAlert } from "lucide-react"
import { WhatsAppIcon } from "@/components/domain/whatsapp-icon"
import { toast } from "@/lib/toast"
import type { Seller } from "@/api/types"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import labels from "@/data/labels.json"
import { fill, formatLastRead, whatsappUrl } from "@/lib/format"
import copy from "./copy.json"

/** Tiendas sin conexión: arriba de todo, porque sus números no entran en el resto del dashboard. */
export function OfflineBanner({ offline }: { offline: Seller[] }) {
  const t = copy.offline
  if (!offline.length) return null
  return (
    <div className="mb-4 flex flex-col gap-2">
      {offline.map(seller => {
        const when = formatLastRead(seller.minutesSinceRead)
        const contact = seller.contactName.split(" ")[0]
        return (
          <Alert key={seller.id} variant="destructive" className="border-delete/30 bg-delete-soft/40 px-4 py-3">
            <TriangleAlert />
            <AlertTitle>{fill(t.title, { name: seller.name, when })}</AlertTitle>
            <AlertDescription>
              <p>{fill(t.body, { reason: labels.offlineReason })}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Button variant="outline" size="sm" onClick={() => toast.error(fill(t.testResult, { name: seller.name, reason: labels.offlineReason }))}>
                  {t.test}
                </Button>
                <Button
                  variant="ghost" className="text-whatsapp hover:text-whatsapp"
                  size="sm"
                  nativeButton={false}
                  render={<a href={whatsappUrl(seller.phone, fill(t.newKeyMessage, { contact, when }))} target="_blank" rel="noopener noreferrer" />}
                >
                  <WhatsAppIcon />
                  {t.newKey}
                </Button>
                <Button variant="link" size="sm" nativeButton={false} render={<Link to={`/vendedores/${seller.id}`} />}>
                  {t.profile}
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )
      })}
    </div>
  )
}
