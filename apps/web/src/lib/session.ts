// Sesión: la cookie la maneja el servidor; acá solo se recuerda quién es.
import { ApiError, request, setCurrentUserId, type User } from "@/api"

let current: User | null = null

function setUser(user: User) {
  current = user
  setCurrentUserId(user.id)
  return user
}

/** Usuario con la sesión abierta o null. Pregunta al servidor una vez por carga de la página. */
export async function loadSession(): Promise<User | null> {
  if (current) return current
  try {
    return setUser(await request<User>("GET", "/auth/me"))
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

/** Solo dentro del shell, donde siempre hay sesión. */
export const isAdmin = () => current?.role === "admin"
export const currentUser = () => current

export const signIn = async (email: string, password: string) => setUser(await request<User>("POST", "/auth/login", { email, password }))
export const register = (data: { name: string; email: string; password: string }) => request<void>("POST", "/auth/register", data)

/** Cierra la sesión y recarga: no queda ningún dato en memoria. */
export async function signOut() {
  await request<void>("POST", "/auth/logout")
  window.location.assign("/ingresar?salio=1")
}

/** Ruta interna a la que volver después de ingresar; descarta cualquier cosa que pueda salir del sitio. */
export function safeReturnPath(value: string | null): string {
  return value && /^\/(?![/\\])/.test(value) && !value.startsWith("/ingresar") ? value : "/hoy"
}
