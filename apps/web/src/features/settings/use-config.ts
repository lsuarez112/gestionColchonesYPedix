// Estado local de Configuración (sin backend): cada cambio avisa con "Deshacer" y queda en Actividad.
import { useCallback, useState } from "react"
import { CURRENT_USER_ID, getAccount, getAlerts, getSellers, useData } from "@/api"
import type { ActivityEntry, FieldId, Role, Seller, Settings, User } from "@/api/types"
import { plural } from "@/lib/format"
import { openAlerts } from "@/lib/metrics"
import { toast } from "@/lib/toast"
import copy from "./copy.json"

export type LocalSeller = Seller & { logo: string | null }
export type LocalUser = User & { invited?: boolean }
export type IgnoreExpiry = keyof typeof copy.alerts.ignore.expiryOptions

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""))

/** "5,5" o "5.5" → 5.5; lo que no sea número queda en 0 y nunca es negativo. */
export const parseNumber = (text: string) => Math.max(0, parseFloat(text.replace(",", ".")) || 0)
export const formatNumber = (n: number) => String(n).replace(".", ",")

interface Change {
  /** Texto del aviso. */
  message: string
  /** Texto de Actividad (por defecto, el del aviso). */
  log?: string
  sellerId?: string | null
}

export function useConfig() {
  const account = useData(getAccount)
  const baseSellers = useData(getSellers)
  const alerts = useData(getAlerts)

  const [settings, setSettings] = useState<Settings>(account.settings)
  const [ignoreExpiry, setIgnoreExpiry] = useState<IgnoreExpiry>("master")
  const [sellers, setSellers] = useState<LocalSeller[]>(() => baseSellers.map(s => ({ ...s, logo: null })))
  const [users, setUsers] = useState<LocalUser[]>(account.users)
  const [activity, setActivity] = useState<ActivityEntry[]>(account.activity)

  /** Para mostrar el nombre de quien hizo algo, aunque ya no tenga acceso. */
  const knownUsers = new Map([...account.users, ...users].map(u => [u.id, u]))

  const log = useCallback((text: string, sellerId: string | null = null) => {
    setActivity(list => [{ minutesAgo: 0, by: CURRENT_USER_ID, text, sellerId }, ...list])
  }, [])

  /** Aplica un cambio, lo registra y ofrece deshacerlo. */
  const commit = useCallback((change: Change, undo: () => void) => {
    log(change.log ?? change.message, change.sellerId ?? null)
    toast(change.message, { action: { label: copy.undo, onClick: undo } })
  }, [log])

  const setSetting = <K extends keyof Settings>(key: K, value: Settings[K], change: Change) => {
    const previous = settings[key]
    if (Object.is(previous, value)) return
    setSettings(s => ({ ...s, [key]: value }))
    commit(change, () => setSettings(s => ({ ...s, [key]: previous })))
  }

  const setField = (id: FieldId, on: boolean, change: Change) => {
    setSettings(s => ({ ...s, fields: { ...s.fields, [id]: on } }))
    commit(change, () => setSettings(s => ({ ...s, fields: { ...s.fields, [id]: !on } })))
  }

  const setTolerance = (value: number) => {
    const previous = settings.priceTolerancePct
    if (previous === value) return
    const count = openAlerts(alerts, { ...settings, priceTolerancePct: value }).length
    setSetting("priceTolerancePct", value, {
      message: `${fill(copy.alerts.tolerance.toast, { value: formatNumber(value) })}. ${plural(count, ...(copy.alerts.tolerance.count as [string, string]))}`,
      log: fill(copy.alerts.tolerance.log, { from: formatNumber(previous), to: formatNumber(value) }),
    })
  }

  const setExpiry = (value: IgnoreExpiry) => {
    const previous = ignoreExpiry
    if (previous === value) return
    setIgnoreExpiry(value)
    const label = `${copy.alerts.ignore.expiry}: ${copy.alerts.ignore.expiryOptions[value]}`
    commit({ message: label }, () => setIgnoreExpiry(previous))
  }

  // --- Vendedores ---
  const patchSeller = (id: string, patch: Partial<LocalSeller>) => setSellers(list => list.map(s => (s.id === id ? { ...s, ...patch } : s)))

  const addSeller = (seller: LocalSeller) => {
    setSellers(list => [...list, seller])
    commit(
      { message: fill(copy.sellers.added, { name: seller.name }), log: fill(copy.sellers.addedLog, { name: seller.name }), sellerId: seller.id },
      () => setSellers(list => list.filter(s => s.id !== seller.id)),
    )
  }

  const removeSeller = (seller: LocalSeller) => {
    const index = sellers.findIndex(s => s.id === seller.id)
    setSellers(list => list.filter(s => s.id !== seller.id))
    commit(
      { message: fill(copy.sellers.removed, { name: seller.name }), log: copy.sellers.removedLog, sellerId: seller.id },
      () => {
        setSellers(list => [...list.slice(0, index), seller, ...list.slice(index)])
        log(copy.sellers.restoredLog, seller.id)
      },
    )
  }

  const setSellerColor = (seller: LocalSeller, series: number) => {
    if (seller.series === series) return
    const previous = seller.series
    patchSeller(seller.id, { series })
    commit({ message: fill(copy.sellers.colorChanged, { name: seller.name }), sellerId: seller.id }, () => patchSeller(seller.id, { series: previous }))
  }

  const setSellerLogo = (seller: LocalSeller, logo: string | null) => {
    const previous = seller.logo
    patchSeller(seller.id, { logo })
    commit(
      { message: fill(logo ? copy.sellers.logoUpdated : copy.sellers.logoRemoved, { name: seller.name }), sellerId: seller.id },
      () => patchSeller(seller.id, { logo: previous }),
    )
  }

  const setSellerPhone = (seller: LocalSeller, phone: string) => {
    const previous = seller.phone
    if (previous === phone) return
    patchSeller(seller.id, { phone })
    commit({ message: fill(copy.sellers.phoneUpdated, { name: seller.name }), sellerId: seller.id }, () => patchSeller(seller.id, { phone: previous }))
  }

  /** Clave nueva ya probada: la tienda vuelve a estar conectada. */
  const saveSellerKey = (seller: LocalSeller) => {
    const previous = { connection: seller.connection, minutesSinceRead: seller.minutesSinceRead }
    patchSeller(seller.id, { connection: "ok", minutesSinceRead: 0 })
    commit(
      { message: fill(copy.sellers.keySaved, { name: seller.name }), log: copy.sellers.keySavedLog, sellerId: seller.id },
      () => patchSeller(seller.id, previous),
    )
  }

  // --- Usuarios ---
  const setUserRole = (user: LocalUser, role: Role, roleName: (r: Role) => string) => {
    const previous = user.role
    if (previous === role) return
    const vars = { name: user.name, role: roleName(role) }
    setUsers(list => list.map(u => (u.id === user.id ? { ...u, role } : u)))
    commit(
      { message: fill(copy.users.roleChanged, vars), log: fill(copy.users.roleLog, vars) },
      () => setUsers(list => list.map(u => (u.id === user.id ? { ...u, role: previous } : u))),
    )
  }

  const inviteUser = (user: LocalUser, roleLabel: string) => {
    setUsers(list => [...list, user])
    commit(
      { message: fill(copy.users.invitedToast, { email: user.email }), log: fill(copy.users.invitedLog, { email: user.email, role: roleLabel.toLowerCase() }) },
      () => setUsers(list => list.filter(u => u.id !== user.id)),
    )
  }

  const removeUser = (user: LocalUser) => {
    const index = users.findIndex(u => u.id === user.id)
    setUsers(list => list.filter(u => u.id !== user.id))
    commit(
      { message: fill(copy.users.removed, { name: user.name }), log: fill(copy.users.removedLog, { name: user.name }) },
      () => {
        setUsers(list => [...list.slice(0, index), user, ...list.slice(index)])
        log(fill(copy.users.restoredLog, { name: user.name }))
      },
    )
  }

  return {
    account, settings, ignoreExpiry, sellers, users, activity, knownUsers,
    setSetting, setField, setTolerance, setExpiry,
    addSeller, removeSeller, setSellerColor, setSellerLogo, setSellerPhone, saveSellerKey,
    setUserRole, inviteUser, removeUser,
  }
}

export type Config = ReturnType<typeof useConfig>
