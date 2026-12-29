// Capa de datos: las pantallas leen con `useData(getX)` (misma promesa por versión de los datos, ver resource.ts)
// y guardan con `mutate`. Contrato en docs/api-contract.md.
import accountJson from "@/data/account.json"
import catalogJson from "@/data/catalog.json"
import { request } from "./client"
import { refreshData } from "./data-provider"
import { resource } from "./resource"
import { can } from "@/lib/permissions"
import type { Account, Alert, Catalog, Category, Order, PaymentLink, PaymentPlan, PedixInbox, PedixProductLink, Product, Seller, StockDocument, Store, User } from "./types"

export type * from "./types"
export { DataProvider, refreshData, useData, useDataRefresh, useDataVersion } from "./data-provider"
export { ApiError, newRequestId, request } from "./client"
export { currentVersion } from "./resource"

export const getStores = resource(() => request<Store[]>("GET", "/stores"))
export const getSellers = resource(() => request<Seller[]>("GET", "/sellers"))
export const getProducts = resource(() => request<Product[]>("GET", "/products"))
export const getCategories = resource(() => request<Category[]>("GET", "/categories"))
// Sin permiso no se piden (la API daría 403): las pantallas que los cruzan ven una lista vacía.
const NO_ORDERS: Order[] = []
const NO_DOCUMENTS: StockDocument[] = []
export const getOrders = resource(async () => (can("orders") || can("reports") ? request<Order[]>("GET", "/orders") : NO_ORDERS))
export const getDocuments = resource(async () => (can("documents") ? request<StockDocument[]>("GET", "/documents") : NO_DOCUMENTS))
const NO_INBOX: PedixInbox = { orders: [], unreadable: [], accounts: [] }
const NO_LINKS: PedixProductLink[] = []
export const getPedixInbox = resource(async () => (can("orders") ? request<PedixInbox>("GET", "/pedix/inbox") : NO_INBOX))
export const getPedixLinks = resource(async () => (can("orders") ? request<PedixProductLink[]>("GET", "/pedix/links") : NO_LINKS))
const NO_PAYMENT_PLANS: PaymentPlan[] = []
const NO_PAYMENT_LINKS: PaymentLink[] = []
export const getPaymentPlans = resource(async () => (can("payments") ? request<PaymentPlan[]>("GET", "/payments/plans") : NO_PAYMENT_PLANS))
const NO_PAYMENT_MODES = { live: false, test: false }
/** Con qué credenciales de Mercado Pago cuenta la API. */
export const getPaymentModes = resource(async () => (can("payments") ? request<typeof NO_PAYMENT_MODES>("GET", "/payments/modes") : NO_PAYMENT_MODES))
export const getPaymentLinks = resource(async () => (can("payments") ? request<PaymentLink[]>("GET", "/payments/links") : NO_PAYMENT_LINKS))
export const getUsers = resource(() => request<User[]>("GET", "/users"))

// PENDIENTE (Pedix): las alertas comparan el catálogo de cada vendedor con el master; sin vincular, no hay.
const NO_ALERTS: Alert[] = []
export const getAlerts = resource(async () => NO_ALERTS)
export const getCatalog = resource(async () => ({ ...(catalogJson as unknown as Omit<Catalog, "products">), products: await getProducts() }))
/** Usuarios de la API; la configuración (límites de espera, plantillas) todavía es fija. */
export const getAccount = resource(async () => ({ ...accountJson, activity: [], users: await getUsers() }) as Account)

/** Guarda en la API y vuelve a leer los datos, también si falló: un 409 suele ser que otro lo cambió antes. */
export async function mutate<T>(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  try {
    return await request<T>(method, path, body)
  } finally {
    refreshData()
  }
}

/** Usuario con la sesión abierta; lo fija el ingreso (lib/session.ts) antes de mostrar cualquier pantalla. */
export let CURRENT_USER_ID = ""
export const setCurrentUserId = (id: string) => {
  CURRENT_USER_ID = id
}
