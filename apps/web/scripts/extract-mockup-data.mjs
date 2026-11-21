// Converts the sample data in mockup/datos.js into src/data/*.json so the app shows exactly
// what the static mockup shows. Re-run whenever datos.js changes:
//   pnpm --filter @gestor/web data:mockup
// Keys are in English (same naming as apps/api); user-facing labels stay in Spanish.
// Dates stay relative (daysAgo + minuteOfDay); src/api turns them into real Dates.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "..")
const source = readFileSync(resolve(root, "../../mockup/datos.js"), "utf8")
const ctx = vm.createContext({ Date, Math, Intl, String, Object, Array, Number, JSON, encodeURIComponent })
// Top-level consts don't land on the context object, so they're exported by hand.
vm.runInContext(
  source + "\n;globalThis.__out = { vendedores, pedidos, alertas, CATALOGO, CAMPOS, GRUPOS, usuarios, ROLES, cfg, actividad, minutoActual };",
  ctx,
)
const d = ctx.__out

const FIELD_ID = {
  "Precio": "price", "Precio de oferta": "salePrice", "Disponibilidad": "availability", "Producto faltante": "missingProduct",
  "Nombre": "name", "Categoría": "category", "Variantes": "variants", "Imagen principal": "mainImage", "Descripción": "description",
}
const STATUS = { Pendiente: "pending", Confirmado: "confirmed", Entregado: "delivered", Cancelado: "cancelled" }
const DELIVERY = { "Envío a domicilio": "delivery", "Retiro en local": "pickup" }
const PAYMENT = { "Transferencia": "bank_transfer", "Mercado Pago": "mercado_pago", "Tarjeta de crédito": "credit_card", "Efectivo al recibir": "cash_on_delivery" }
const ROLE = { admin: "admin", operacion: "operations", lectura: "readonly" }
const who = id => (id === "sistema" ? "system" : id)
const pick = (map, key) => {
  if (!(key in map)) throw new Error(`No English id for "${key}"`)
  return map[key]
}

const sellers = d.vendedores.map(v => ({
  id: v.id, name: v.nombre, zone: v.zona, connection: v.conexion,
  minutesSinceRead: v.lecturaMin, contactName: v.contacto, phone: v.telefono,
  series: v.serie, storeUrl: v.tienda, adminUrl: v.admin,
}))

const orders = d.pedidos.map(p => ({
  number: p.numero, sellerId: p.vendedor, daysAgo: p.dia, minuteOfDay: p.minuto,
  customerName: p.cliente, customerPhone: p.telefono, customerAddress: p.direccion,
  deliveryMethod: pick(DELIVERY, p.entrega), paymentMethod: pick(PAYMENT, p.pago),
  status: pick(STATUS, p.estado), total: p.total,
  items: p.items.map(i => ({ sku: i.sku, name: i.nombre, price: i.precio, quantity: i.cantidad })),
  claimedBy: p.tomado ?? null,
}))

const alerts = d.alertas.map(a => ({
  sellerId: a.vendedor, sku: a.sku, productName: a.producto, detectedHoursAgo: a.horas,
  notified: a.aviso ? { minutesAgo: a.aviso.min, by: a.aviso.quien } : null,
  claimedBy: a.tomada ?? null, reopened: !!a.reabierta,
  fields: a.campos.map(c => ({ field: pick(FIELD_ID, c.campo), master: c.master, seller: c.vendedor, ...(c.pct != null && { pricePct: c.pct }) })),
}))

const catalog = {
  products: d.CATALOGO.map(([sku, name, price]) => ({ sku, name, price })),
  fields: d.CAMPOS.map(([label, description, group]) => ({ id: pick(FIELD_ID, label), label, description, group })),
  groups: d.GRUPOS,
}

const placeholders = t => t.replaceAll("{contacto}", "{contact}").replaceAll("{vendedor}", "{seller}").replaceAll("{diferencias}", "{differences}")
  .replaceAll("{pedido}", "{order}").replaceAll("{cliente}", "{customer}").replaceAll("{espera}", "{wait}")
const c = d.cfg
const account = {
  users: d.usuarios.map(u => ({ id: u.id, name: u.nombre, email: u.email, role: pick(ROLE, u.rol), lastSeenMinutes: u.visto })),
  roles: d.ROLES.map(([id, name, description]) => ({ id: pick(ROLE, id), name, description })),
  settings: {
    fields: Object.fromEntries(Object.entries(c.campos).map(([k, v]) => [pick(FIELD_ID, k), v])),
    priceTolerancePct: c.tolerancia, rereadEveryMinutes: Number(c.releer), priceSource: c.vigencia,
    snoozeDays: c.posponerDias, offlineAfterHours: c.horasSinConexion, waitThresholdHours: c.umbralEspera,
    notifyPendingOrders: c.avisoPedidos, notifyOffline: c.avisoConexion, channel: c.canal, recipient: c.destino,
    emailDigest: c.resumenEmail, email: c.email,
    alertTemplate: placeholders(c.plantilla), orderTemplate: placeholders(c.plantillaPedido),
  },
  activity: d.actividad.map(x => ({ minutesAgo: Math.round((Date.now() - x.t) / 6e4), by: who(x.quien), text: x.texto, sellerId: x.vendedor })),
}

const out = resolve(root, "src/data")
mkdirSync(out, { recursive: true })
// orders.json is compact (hundreds of rows); the rest stays readable.
const save = (name, data) => writeFileSync(resolve(out, name), JSON.stringify(data, null, name === "orders.json" ? 0 : 1) + "\n")
save("sellers.json", sellers)
save("orders.json", { generatedAtMinute: d.minutoActual, orders })
save("alerts.json", alerts)
save("catalog.json", catalog)
save("account.json", account)
console.log(`${sellers.length} sellers, ${orders.length} orders, ${alerts.length} alerts`)
