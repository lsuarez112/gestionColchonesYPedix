import { eq, isNull, or } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { ApiError } from "./http.ts";

/**
 * Permisos por módulo y por usuario. Cada usuario tiene, por módulo, "none", "view" o "edit"; lo que no figura es
 * "none". El administrador puede todo, sin importar lo guardado. Configuración (usuarios y tiendas) sigue siendo solo
 * de administradores. La misma lista vive en apps/web/src/lib/permissions.ts.
 *
 * Pedidos se reparte en partes que se dan por separado: "orders" es ver y cargar o editar; "fulfillment",
 * confirmar, despachar, entregar y emitir el remito; "cancel", cancelar; "payments", los links de pago.
 */
export const MODULES = ["orders", "fulfillment", "cancel", "payments", "stock", "prices", "documents", "sellers", "reports"] as const;
export const LEVELS = ["none", "view", "edit"] as const;

export type Module = (typeof MODULES)[number];
export type Level = (typeof LEVELS)[number];
export type Permissions = Partial<Record<Module, Level>>;

const RANK: Record<Level, number> = { none: 0, view: 1, edit: 2 };

/** Reportes solo se miran: no tiene "edit". */
const VIEW_ONLY: readonly Module[] = ["reports"];
/** Acciones: se pueden o no ("edit" o "none"); no hay nada que ver. */
const ACTION_ONLY: readonly Module[] = ["fulfillment", "cancel"];

export const permissionsSchema = z
  .partialRecord(z.enum(MODULES), z.enum(LEVELS))
  .transform((p) => {
    const clean: Permissions = {};
    for (const m of MODULES) {
      const level = p[m] === "edit" && VIEW_ONLY.includes(m) ? "view" : p[m] === "view" && ACTION_ONLY.includes(m) ? "none" : p[m];
      if (level && level !== "none") clean[m] = level;
    }
    return clean;
  });

/** El único vendedor cuyos pedidos puede ver y tocar (y si además los que no tienen vendedor), o null si no tiene ese límite. */
export type Scope = { sellerId: string; unassigned: boolean } | null;
export const sellerScope = (user: { role: "admin" | "operations"; sellerId: string | null; seesUnassigned: boolean }): Scope =>
  user.role === "admin" || user.sellerId === null ? null : { sellerId: user.sellerId, unassigned: user.seesUnassigned };
/** `sellerId`: el del pedido. */
export const inScope = (scope: Scope, sellerId: string | null) =>
  scope === null || (sellerId === null ? scope.unassigned : sellerId === scope.sellerId);
/** La misma regla, como condición de una consulta. */
export const scopeWhere = (scope: Scope, column: AnyPgColumn) =>
  scope === null ? undefined : or(eq(column, scope.sellerId), scope.unassigned ? isNull(column) : undefined);

type Subject = { role: "admin" | "operations"; permissions: Permissions };

export function can(user: Subject, module: Module, level: Exclude<Level, "none"> = "view"): boolean {
  if (user.role === "admin") return true;
  return RANK[user.permissions[module] ?? "none"] >= RANK[level];
}

/** Un requisito: [módulo, nivel]. Una lista de requisitos se cumple con cualquiera de ellos. */
export type Requirement = readonly [Module, Exclude<Level, "none">];

export function assertCan(user: Subject, ...anyOf: readonly Requirement[]) {
  if (anyOf.some(([m, l]) => can(user, m, l))) return;
  throw new ApiError(403, "forbidden", "Tu usuario no tiene permiso para esto. Pedíselo a un administrador.");
}
