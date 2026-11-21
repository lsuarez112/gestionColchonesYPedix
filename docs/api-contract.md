# Contrato de datos del front (`apps/web`)

Lo que la UI necesita de la API. Hoy lo sirven los JSON de `apps/web/src/data/` detrás de `apps/web/src/api/index.ts`;
cuando existan los endpoints, cada función pasa a ser un `fetch` a `${VITE_API_URL}` con **esta misma forma** y la UI
no cambia. Los tipos exactos están en `apps/web/src/api/types.ts`; las claves siguen el estilo de `apps/api`
(camelCase en inglés). Fechas en ISO 8601 con zona; importes en pesos como número (sin formato).

| Función del front | Endpoint propuesto | Respuesta |
|---|---|---|
| `getSellers()` | `GET /sellers` | `Seller[]` |
| `getOrders()` | `GET /orders?from=&to=&sellerId=&status=` | `Order[]` |
| `getAlerts()` | `GET /alerts` | `Alert[]` |
| `getCatalog()` | `GET /catalog` | `Catalog` |
| `getAccount()` | `GET /me/account` | `Account` |

Acciones que hoy son locales en el front y necesitarán endpoint: releer tiendas (`POST /sellers/reread`), probar
conexión (`POST /sellers/:id/test`), tomar / soltar pedido o alerta (`PUT /orders/:number/claim`,
`PUT /alerts/:id/claim`), ignorar / posponer un campo (`PUT /alerts/:id/fields/:field`), registrar un aviso enviado
(`POST /alerts/:id/notifications`), guardar configuración (`PATCH /me/account/settings`), alta y baja de vendedor.

## Seller

| Campo | Tipo | Ejemplo | Notas |
|---|---|---|---|
| `id` | string | `"cordoba"` | |
| `name` | string | `"Colchones y Hogar Córdoba"` | |
| `zone` | string | `"Córdoba Capital"` | |
| `connection` | `"ok" \| "error"` | `"error"` | `error` = Pedix rechazó la clave de lectura |
| `minutesSinceRead` | number | `4` | Desde la última lectura **buena**. Con la API: `lastReadAt` (ISO) |
| `contactName` | string | `"Andrea Bustos"` | |
| `phone` | string | `"5493515550142"` | Solo dígitos, para WhatsApp |
| `series` | number 1–5 | `1` | Color del vendedor; único por vendedor |
| `storeUrl` · `adminUrl` | string | `"https://pedix.app/…"` | |

## Order

| Campo | Tipo | Ejemplo | Notas |
|---|---|---|---|
| `number` | string | `"#1042"` | Número de Pedix, con `#` |
| `sellerId` | string | `"cordoba"` | |
| `createdAt` | Date (ISO en la API) | `"2026-11-19T13:56:00-03:00"` | En los JSON de muestra: `daysAgo` + `minuteOfDay` |
| `customerName` · `customerPhone` | string | | |
| `customerAddress` | string \| null | | null si retira en el local |
| `deliveryMethod` | `"delivery" \| "pickup"` | | |
| `paymentMethod` | `"bank_transfer" \| "mercado_pago" \| "credit_card" \| "cash_on_delivery"` | | |
| `status` | `"pending" \| "confirmed" \| "delivered" \| "cancelled"` | | `pending` = por confirmar |
| `total` | number | `489900` | |
| `items` | `{ sku, name, price, quantity }[]` | | |
| `claimedBy` | string \| null | `"marina"` | Usuario que lo tomó |
| `notes` | string \| null | `"Llamar antes de las 18"` | Observación interna del equipo. Es nuestra (no viene de Pedix): `PATCH /orders/:number { notes }` |
| `deliveryDate` · `deliverySlot` | string \| null | `"2026-11-24"` · `"9 a 13 h"` | Día y franja de entrega acordados. Nuestros |
| (cualquier campo) | | | Los pedidos se guardan en nuestra base: lo editado en el gestor (`PATCH /orders/:number`) pisa lo leído de Pedix y queda registrado quién y cuándo |

### Remito

| Campo | Tipo | Ejemplo | Notas |
|---|---|---|---|
| `orderNumber` | string | `"#0388"` | Un remito por pedido |
| `number` | string | `"0001-00000001"` | Punto de venta y correlativo, lo asigna el servidor al emitir |
| `issuedAt` | string (ISO) | | |

## Alert

Un producto de un vendedor que no coincide con la master.

| Campo | Tipo | Notas |
|---|---|---|
| `sellerId` · `sku` · `productName` | string | |
| `detectedHoursAgo` | number | Con la API: `detectedAt` (ISO) |
| `notified` | `{ minutesAgo, by } \| null` | Último aviso enviado al vendedor |
| `claimedBy` | string \| null | |
| `reopened` | boolean | Se había corregido y volvió a aparecer |
| `resolved` | boolean? | Se resolvió sola al releer |
| `fields` | `AlertField[]` | Diferencia campo por campo |

`AlertField`: `field` (`price`, `salePrice`, `availability`, `missingProduct`, `name`, `category`, `variants`,
`mainImage`, `description`), `master` y `seller` (texto tal como se muestra), `pricePct?` (diferencia de precio en %,
para la tolerancia), `ignored?` (hasta que cambie el valor), `snoozedDays?` (días que faltan).

## Catalog

`products: { sku, name, price }[]` · `fields: { id, label, description, group }[]` (`group` 1 = precio y stock,
2 = nombre y categoría, 3 = imagen y descripción; ordena la gravedad) · `groups: { "1": "Precio y stock", … }`.

## Account

- `users: { id, name, email, role: "admin" | "operations" | "readonly", lastSeenMinutes }[]`
- `roles: { id, name, description }[]`
- `settings`: `fields` (qué se compara), `priceTolerancePct`, `rereadEveryMinutes`, `priceSource`, `snoozeDays`,
  `offlineAfterHours`, `waitThresholdHours`, `notifyPendingOrders`, `notifyOffline`, `channel`, `recipient`,
  `emailDigest`, `email`, `alertTemplate` (`{contact} {seller} {differences}`), `orderTemplate`
  (`{contact} {seller} {order} {customer} {total} {wait}`).
- `activity: { minutesAgo, by (id o "system"), text, sellerId }[]` — auditoría de quién hizo qué.
