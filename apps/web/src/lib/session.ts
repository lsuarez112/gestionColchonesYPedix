// Sesión de la maqueta: acepta cualquier contraseña y solo recuerda que se ingresó.
// "Mantener la sesión" la guarda en localStorage; si no, dura lo que la pestaña (sessionStorage).
// Con backend, esto pasa a ser la cookie de sesión del servidor y `hasSession` una consulta.
const KEY = "gestor:sesion"

function stores(): Storage[] {
  try {
    return [localStorage, sessionStorage]
  } catch {
    return []
  }
}

export function hasSession(): boolean {
  return stores().some(store => {
    try {
      return store.getItem(KEY) === "1"
    } catch {
      return false
    }
  })
}

export function signIn(remember: boolean) {
  try {
    ;(remember ? localStorage : sessionStorage).setItem(KEY, "1")
  } catch {
    // Sin almacenamiento (modo privado estricto): la sesión no se guarda, pero se puede entrar igual.
  }
}

export function signOut() {
  for (const store of stores()) {
    try {
      store.removeItem(KEY)
    } catch {
      // nada que borrar
    }
  }
}

/** Ruta interna a la que volver después de ingresar; descarta cualquier cosa que no empiece con "/". */
export function safeReturnPath(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/ingresar") ? value : "/hoy"
}
