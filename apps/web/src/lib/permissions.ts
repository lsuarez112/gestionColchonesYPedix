// Permisos por módulo y por usuario: "none", "view" o "edit" (lo que no figura es "none"). El administrador puede todo.
// La API aplica las mismas reglas (apps/api/src/modules/manager/permissions.ts); acá solo se esconde lo que daría 403.
import type { Level, Module, Permissions, User } from "@/api"
import { currentUser } from "./session"

export const MODULES: readonly Module[] = ["orders", "stock", "prices", "documents", "sellers", "reports"]
/** Reportes solo se miran. */
export const VIEW_ONLY: readonly Module[] = ["reports"]

const RANK: Record<Level, number> = { none: 0, view: 1, edit: 2 }

export function userCan(user: Pick<User, "role" | "permissions"> | null, module: Module, level: Exclude<Level, "none"> = "view") {
  if (!user) return false
  if (user.role === "admin") return true
  return RANK[user.permissions[module] ?? "none"] >= RANK[level]
}

/** El usuario con la sesión abierta puede `level` en `module`. Solo dentro del shell, donde siempre hay sesión. */
export const can = (module: Module, level: Exclude<Level, "none"> = "view") => userCan(currentUser(), module, level)

/** El precio de lista: lo ve quien tiene Precios y quien carga pedidos (la API lo manda en null a los demás). */
export const canSeePrices = () => can("prices") || can("orders", "edit")

export const levelOf = (permissions: Permissions, module: Module): Level => permissions[module] ?? "none"
