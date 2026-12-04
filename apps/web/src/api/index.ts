// Capa de datos: las pantallas leen con `useData(getX)` (misma promesa por versión de los datos, ver resource.ts)
// y guardan con `mutate`. Contrato en docs/api-contract.md.
import accountJson from "@/data/account.json"
import catalogJson from "@/data/catalog.json"
import { request } from "./client"
import { refreshData } from "./data-provider"
import { resource } from "./resource"
import type { Account, Alert, Catalog, Order, Product, Seller, StockDocument, Store, User } from "./types"

export type * from "./types"
export { DataProvider, useData, useDataRefresh, useDataVersion } from "./data-provider"
export { ApiError, newRequestId, request } from "./client"

export const getStores = resource(() => request<Store[]>("GET", "/stores"))
export const getSellers = resource(() => request<Seller[]>("GET", "/sellers"))
export const getProducts = resource(() => request<Product[]>("GET", "/products"))
export const getOrders = resource(() => request<Order[]>("GET", "/orders"))
export const getDocuments = resource(() => request<StockDocument[]>("GET", "/documents"))
export const getUsers = resource(() => request<User[]>("GET", "/users"))

// PENDIENTE (Pedix): las alertas comparan el catálogo de cada vendedor con el master; sin vincular, no hay.
const NO_ALERTS: Alert[] = []
export const getAlerts = resource(async () => NO_ALERTS)
export const getCatalog = resource(async () => ({ ...(catalogJson as unknown as Omit<Catalog, "products">), products: await getProducts() }))
/** Usuarios de la API; la configuración (límites de espera, plantillas) todavía es fija. */
export const getAccount = resource(async () => ({ ...accountJson, activity: [], users: await getUsers() }) as Account)

/** Guarda en la API y vuelve a leer los datos, también si falló: un 409 suele ser que otro lo cambió antes. */
export async function mutate<T>(method: "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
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
