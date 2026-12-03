// Capturas del dev server con el Chrome instalado (puppeteer-core, sin bajar navegador).
//   pnpm --filter @gestor/web screenshot <ruta> <salida.png> [--dark] [--mobile] [--full] [--sin-sesion]
// Ej.: pnpm --filter @gestor/web screenshot componentes ../../capturas/componentes.png --dark --full
// Ruta sin barra inicial ("vendedores/cordoba"), porque Git Bash convierte "/x" en ruta de Windows.
// Requiere `pnpm dev:web` corriendo (puerto 5173). Movimiento reducido: las animaciones no tapan nada.
import puppeteer from "puppeteer-core"

const [route = "/", out = "captura.png", ...flags] = process.argv.slice(2)
const dark = flags.includes("--dark"), mobile = flags.includes("--mobile"), full = flags.includes("--full")
// Con sesión abierta salvo --sin-sesion (para capturar Ingresar o probar la redirección).
const signedOut = flags.includes("--sin-sesion")
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe"

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
try {
  const page = await browser.newPage()
  await page.setViewport(mobile ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1440, height: 1000 })
  await page.emulateMediaFeatures([
    { name: "prefers-color-scheme", value: dark ? "dark" : "light" },
    { name: "prefers-reduced-motion", value: "reduce" },
  ])
  const origin = process.env.WEB_URL ?? "http://localhost:5173"
  if (!signedOut) {
    await page.goto(`${origin}/ingresar`)
    const status = await page.evaluate(
      (email, password) => fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) }).then(r => r.status),
      process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD,
    )
    if (status !== 200) throw new Error(`No se pudo ingresar (${status}): definir ADMIN_EMAIL y ADMIN_PASSWORD`)
  }
  const errors = []
  page.on("pageerror", e => errors.push(e.message))
  page.on("console", m => m.type() === "error" && errors.push(m.text()))
  // En Git Bash "/hoy" llega convertido en ruta de Windows: se acepta también "hoy".
  const path = "/" + route.replace(/^.*?(?=[^/\\:]*$)/, m => (m.includes(":") ? "" : m)).replace(/^\/+/, "")
  // WEB_URL para usar otro servidor (ej. uno propio en otro puerto).
  await page.goto(`${origin}${path}`, { waitUntil: "networkidle0" })
  await new Promise(r => setTimeout(r, 1200))
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  await page.screenshot({ path: out, fullPage: full })
  console.log(out)
  if (overflow > 0) console.log(`AVISO: la página se desborda ${overflow}px en horizontal`)
  if (errors.length) console.log("ERRORES DE CONSOLA:\n" + errors.join("\n"))
} finally {
  await browser.close()
}
