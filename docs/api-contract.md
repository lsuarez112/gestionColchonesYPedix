# Contrato entre `apps/web` y `apps/api`

Todo cuelga de `/api` (mismo dominio que el front; en desarrollo lo reenvía Vite). JSON en camelCase y en inglés,
fechas ISO 8601, importes en pesos como número, cantidades enteras. Los tipos del front están en
`apps/web/src/api/types.ts`.

**Errores**: `{ "error": "<codigo>", "message": "<texto en español para mostrar>" }`. 400 datos inválidos, 401 sin
sesión, 403 sin permiso, 404 no existe, 409 choca con el estado actual (por ejemplo, no alcanza el stock), 429 muchos
intentos.

**Sesión**: cookie `session` (`HttpOnly`, `SameSite=Lax`, `Secure` en producción). Todo pide sesión salvo
`/api/auth/login` y `/api/auth/register`. (A) = solo administrador.

**Reintentos**: los `POST` que crean llevan `requestId` (uuid generado en el teléfono). Repetir el mismo `requestId`
devuelve lo ya creado: un corte de señal no duplica un ingreso.

## Conceptos

- **Tienda (`Store`)**: lugar físico con su propio stock.
- **Vendedor (`Seller`)**: quien vende (una cuenta de Pedix). Tiene una o más tiendas asignadas, en orden de preferencia.
- **Físico (`onHand`)**: unidades que hay en la tienda. Nunca es negativo.
- **Reservado (`reserved`)**: unidades de pedidos `pending` o `confirmed` de esa tienda, más traslados `pending` que
  salen de ella. Se calcula, no se guarda.
- **Disponible** = físico − reservado. Puede ser negativo: es lo que falta para cumplir los pedidos, y se cubre con un
  traslado o un ingreso.

## Ingreso y usuarios

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /auth/register` | `{ name, email, password }` (mínimo 10 caracteres) | 202 siempre (no revela si el mail existe). Queda `pending` |
| `POST /auth/login` | `{ email, password }` | `User` + cookie. 401 `invalid_credentials`; con la clave correcta, 403 `pending_approval` o `disabled` |
| `POST /auth/logout` | | 204 |
| `GET /auth/me` | | `User` |
| `POST /auth/password` | `{ current, next }` | 204; cierra las otras sesiones |
| `GET /users` | | `User[]` |
| `PATCH /users/:id` (A) | `{ status?, role?, password? }` | `User`. Desactivar o cambiar la clave cierra sus sesiones. Un admin no puede quitarse el rol ni desactivarse |

`User`: `{ id, name, email, role: "admin" | "operations", status: "pending" | "active" | "disabled", lastSeenAt, createdAt }`

El primer administrador se crea al arrancar con `ADMIN_EMAIL` y `ADMIN_PASSWORD` si no hay ningún administrador.

## Tiendas y vendedores

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /stores` | | `Store[]` |
| `POST /stores` (A) · `PATCH /stores/:id` (A) | `{ name, address?, active? }` | `Store` |
| `GET /sellers` | | `Seller[]` |
| `POST /sellers` (A) · `PATCH /sellers/:id` (A) | `{ name, zone?, contactName?, phone?, series?, storeUrl?, adminUrl?, storeIds }` | `Seller` |

`Store`: `{ id, name, address, active }`. `Seller`: `{ id, name, zone, contactName, phone, series (1–5), storeUrl,
adminUrl, storeIds, connection: "ok", minutesSinceRead: 0 }`. Los dos últimos son fijos hasta vincular Pedix.
`id` es texto (slug del nombre, único). `storeIds` tiene al menos una tienda; la primera es la preferida.

## Artículos

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /products` | | `Product[]` |
| `POST /products` | `{ sku, name, price, barcode?, minStock? }` | `Product`. 409 si el SKU o el código ya existen |
| `PATCH /products/:sku` | `{ name?, price?, barcode?, minStock?, active? }` | `Product` |

`Product`: `{ sku, name, price, barcode, minStock, active, stock: { storeId, onHand, reserved }[] }`. `minStock` es por
tienda. El SKU no se cambia; va en mayúsculas, sin espacios: `[A-Z0-9._-]{1,40}`. `barcode` es el código de fábrica.
Ni un SKU puede ser igual al `barcode` de otro artículo, ni al revés.

## Pedidos

Estados: `pending → confirmed → dispatched → delivered`, y `cancelled`. Se puede saltear hacia adelante
(retiro en el local: `confirmed → delivered`). No se vuelve atrás; lo entregado o cancelado es final, salvo
`delivered → cancelled` (devolución).

| Paso | Stock |
|---|---|
| Entra el pedido (`pending`) | Queda reservado en su tienda. Se acepta aunque no alcance |
| Pasa a `dispatched` o `delivered` por primera vez | Baja el físico. 409 `insufficient_stock` si no hay |
| `cancelled` antes de salir | Se libera la reserva |
| `cancelled` después de salir | El físico vuelve a la tienda |

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /orders` | | `Order[]`: los abiertos y los de los últimos 90 días, el más nuevo primero |
| `POST /orders` | `{ requestId, sellerId, storeId?, customerName, customerPhone, customerAddress, deliveryMethod, paymentMethod, deliveryDate?, deliverySlot?, notes?, items }` | `Order` |
| `PATCH /orders/:id` | los mismos campos salvo `requestId` y `sellerId`, más `claimedBy` | `Order`. `items` y `storeId` solo antes de salir (409) |
| `POST /orders/:id/status` | `{ status }` | `Order`. Repetir el estado actual no hace nada |
| `POST /orders/:id/remito` | | `Order`. Emite el remito una sola vez |

Sin `storeId`, se elige la primera tienda del vendedor que cubra todo con lo disponible; si ninguna cubre, la preferida.

`Order`: `{ id, number: "#0001", sellerId, storeId, source: "manual" | "pedix", externalRef, createdAt, customerName,
customerPhone, customerAddress | null, deliveryMethod: "delivery" | "pickup", paymentMethod: "bank_transfer" |
"mercado_pago" | "credit_card" | "cash_on_delivery", status, total, items: { sku, name, price, quantity }[], claimedBy |
null, notes | null, deliveryDate | null, deliverySlot | null, stockOut: boolean, remito: { number, issuedAt } | null }`.
`stockOut` = la mercadería ya salió. Un SKU aparece una sola vez por pedido.

## Documentos de stock

| Tipo | Campos | Efecto |
|---|---|---|
| `entry` ingreso | `toStoreId` | Suma enseguida. Queda `done` |
| `exit` salida (rotura, muestra…) | `fromStoreId` | Resta enseguida. 409 si supera lo disponible |
| `count` conteo | `toStoreId` | `quantity` es lo contado (0 vale): el físico pasa a ser eso |
| `transfer` traslado | `fromStoreId`, `toStoreId`, `orderId?` | `pending` reserva en el origen (409 si supera lo disponible) → `in_transit` sale del origen → `done` entra al destino |

Un traslado se cancela en `pending` (libera) o `in_transit` (vuelve al origen). Los demás no se cancelan: se corrigen
con otro documento.

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /documents` | | `StockDocument[]`: abiertos y últimos 90 días, el más nuevo primero |
| `POST /documents` | `{ requestId, type, fromStoreId?, toStoreId?, orderId?, notes?, items: { sku, quantity }[] }` | `StockDocument` |
| `POST /documents/:id/status` | `{ status: "in_transit" \| "done" \| "cancelled" }` | `StockDocument`. Repetir el estado actual no hace nada |
| `GET /movements?sku=&storeId=` | | Últimos 100 `Movement` |

`StockDocument`: `{ id, number: "TRA-0001", type, status: "pending" | "in_transit" | "done" | "cancelled", fromStoreId |
null, toStoreId | null, orderId | null, notes | null, createdBy, createdAt, items: { sku, name, quantity }[] }`.
Prefijos: `ING`, `SAL`, `CON`, `TRA`.

`Movement`: `{ id, createdAt, userId, storeId, sku, quantity (con signo), balance, documentId | null, orderId | null }`.

## Códigos impresos

El QR es un enlace, así también lo abre la cámara común del teléfono:
`/escanear?articulo=<sku>`, `/escanear?pedido=<id>`, `/escanear?documento=<id>`.
El código de barras (Code 128) lleva el SKU. Cualquier otro texto leído se busca como `barcode` o SKU de un artículo.
