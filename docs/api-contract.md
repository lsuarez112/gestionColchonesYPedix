# Contrato entre `apps/web` y `apps/api`

Todo cuelga de `/api` (mismo dominio que el front; en desarrollo lo reenvía Vite). JSON en camelCase y en inglés,
fechas ISO 8601, importes en pesos como número, cantidades enteras. Los tipos del front están en
`apps/web/src/api/types.ts`.

**Errores**: `{ "error": "<codigo>", "message": "<texto en español para mostrar>" }`. 400 datos inválidos, 401 sin
sesión, 403 sin permiso, 404 no existe, 409 choca con el estado actual (por ejemplo, no alcanza el stock), 429 muchos
intentos.

**Sesión**: cookie `session` (`HttpOnly`, `SameSite=Lax`, `Secure` en producción). Todo pide sesión salvo
`/api/auth/login` y `/api/auth/register`. (A) = solo administrador.

**Permisos por módulo**: cada usuario tiene, por módulo, `none`, `view` o `edit` (lo que falta es `none`); al
administrador no se le aplican. Módulos: `orders`, `stock`, `prices`, `documents`, `sellers`, `reports` (este último
solo `view`). Sin el nivel que pide una ruta: 403 `forbidden`. En las tablas, (P:módulo) = nivel que pide la ruta.
Reglas en `apps/api/src/modules/manager/permissions.ts`; el front esconde lo mismo con `apps/web/src/lib/permissions.ts`.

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
| `PATCH /users/:id` (A) | `{ status?, role?, permissions?, password? }` | `User`. Desactivar o cambiar la clave cierra sus sesiones. Un admin no puede quitarse el rol ni desactivarse |

`User`: `{ id, name, email, role: "admin" | "operations", status: "pending" | "active" | "disabled", permissions, lastSeenAt, createdAt }`.
`permissions`: `{ orders?: "view" | "edit", stock?: …, prices?: …, documents?: …, sellers?: …, reports?: "view" }`; `none`
no se guarda. Un registro aprobado empieza sin ningún módulo.

El primer administrador se crea al arrancar con `ADMIN_EMAIL` y `ADMIN_PASSWORD` si no hay ningún administrador.

## Tiendas y vendedores

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /stores` | | `Store[]` |
| `POST /stores` (A) · `PATCH /stores/:id` (A) | `{ name, address?, active? }` | `Store` |
| `DELETE /stores/:id` (A) | | 204. 409 `in_use` si tiene pedidos o documentos (se desactiva) o es la única de un vendedor |
| `GET /sellers` | | `Seller[]` |
| `POST /sellers` (P:sellers edit) · `PATCH /sellers/:id` (P:sellers edit) | `{ name, zone?, contactName?, phone?, series?, color?, storeUrl?, adminUrl?, storeIds, pedixEstablishmentId? }`; `PATCH` también `active?` | `Seller`; `PATCH` suma `cancelledOrders`. `active: false` pide además P:orders edit y cancela sus pedidos `pending` y `confirmed` (los despachados siguen). 409 `account_taken` si otro vendedor ya tiene esa cuenta |
| `DELETE /sellers/:id` (P:sellers edit) | | 204. 409 `in_use` si tiene pedidos |

`Store`: `{ id, name, address, active }`. `Seller`: `{ id, name, zone, contactName, phone, series (1–5),
color (`#rrggbb`; null: el de `series`) | null, storeUrl, adminUrl, storeIds, pedixEstablishmentId | null, active, connection: "ok", minutesSinceRead: 0 }`. Los dos últimos son fijos hasta vincular Pedix.
`id` es texto (slug del nombre, único). `storeIds` tiene al menos una tienda; la primera es la preferida.

## Artículos

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /products` | | `Product[]`. Todos lo leen; `price` llega en `null` sin `prices view` ni `orders edit` |
| `POST /products` (P:stock edit) | `{ sku, name, price?, barcode?, minStock?, description?, categoryId? }` | `Product`. Mandar `price` pide `prices edit`; sin precio queda en 0. 409 si el SKU o el código ya existen |
| `PATCH /products/:sku` | `{ name?, price?, barcode?, minStock?, description?, categoryId?, active?, photos? }` | `Product`. `price` pide `prices edit`; lo demás, `stock edit`. `photos` son los ids que quedan, en orden (la primera es la portada); las que faltan se borran. 409 `photos_changed` si alguno ya no está |
| `POST /products/:sku/photos` (P:stock edit) | la imagen, con `Content-Type: image/jpeg` o `image/webp`, hasta 2 MB | `{ id }`. Queda al final. 409 `too_many_photos` si ya tiene 3 |
| `GET /photos/:id` | | La imagen. No cambia nunca: se guarda en el navegador |
| `GET /categories` | | `Category[]`: `{ id, name }` |
| `POST /categories` · `PATCH /categories/:id` (P:stock edit) | `{ name }` (hasta 60) | `Category`. 409 si ya hay otra con ese nombre |
| `DELETE /categories/:id` (P:stock edit) | | 204. Sus artículos quedan sin categoría |

`Product`: `{ sku, name, price, barcode, minStock, active, description, categoryId | null, photos: id[], stock: { storeId, onHand, reserved }[] }`. `minStock` es por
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
| `GET /orders` (P:orders o reports view) | | `Order[]`: los abiertos y los de los últimos 90 días, el más nuevo primero |
| `GET /orders/latest` (P:orders view) | | `{ order, inbox }`: mayor `id` de los pedidos y de la bandeja de Pedix por resolver (0 si no hay). La app lo consulta cada 20 s para avisar de los nuevos |
| `POST /orders` (P:orders edit; también los de abajo) | `{ requestId, sellerId, storeId?, customerName, customerPhone, customerAddress, deliveryMethod, paymentMethod, deliveryDate?, deliverySlot?, notes?, items }` | `Order` |
| `PATCH /orders/:id` | los mismos campos salvo `requestId` y `sellerId`, más `claimedBy` | `Order`. `items` y `storeId` solo antes de salir (409) |
| `POST /orders/:id/status` | `{ status }` | `Order`. Repetir el estado actual no hace nada |
| `POST /orders/:id/remito` | | `Order`. Emite el remito una sola vez |

Un vendedor desactivado no recibe pedidos: `POST /orders` da 409 `seller_inactive` y los de Pedix esperan en la bandeja
hasta reactivarlo.

Sin `storeId`, se elige la primera tienda del vendedor que cubra todo con lo disponible; si ninguna cubre, la preferida.

`Order`: `{ id, number: "#0001", sellerId, storeId, source: "manual" | "pedix", externalRef, createdAt, customerName,
customerPhone, customerAddress | null, deliveryMethod: "delivery" | "pickup", paymentMethod: "bank_transfer" |
"mercado_pago" | "credit_card" | "cash_on_delivery", status, total, items: { sku, name, price, quantity }[], claimedBy |
null, notes | null, deliveryDate | null, deliverySlot | null, stockOut: boolean, remito: { number, issuedAt } | null }`.
`stockOut` = la mercadería ya salió. Un SKU aparece una sola vez por pedido.

## Pedix (multicuenta)

Todas las cuentas mandan sus pedidos a `POST /webhooks/pedix` (fuera de `/api`, con el JWT de Google). El pedido va al
vendedor cuyo `pedixEstablishmentId` es igual al `establishmentId` del mensaje. Cada renglón se busca por el vínculo
guardado para esa cuenta (`productId` + presentación) y, si no hay y no trae presentación, por SKU igual a `productId`.

Respuesta 200: `{ result, message, messageId, pedixOrderId, gestor }`, o `result: "failed"` con `error` si no se pudo leer.

- `result`: `created`, `updated`, `duplicate`, `outdated` o `failed` (qué pasó con el mensaje).
- `gestor.status`: `imported` (pedido creado), `existing` (ya estaba; los cambios de Pedix no lo modifican),
  `unresolved` (falta un dato, en `problems`) o `dismissed` (el equipo lo descartó).

Lo que queda `unresolved` se reintenta solo al guardar la cuenta de un vendedor, vincular un artículo o dar de alta uno.
Envío, cupón y opciones no tienen campo propio: quedan escritos en `notes`, y `total` es la suma de los artículos.

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /pedix/inbox` (P:orders view) | | `{ orders, unreadable }`: pedidos por resolver (hasta 100) y mensajes ilegibles de los últimos 7 días |
| `POST /pedix/inbox/:id/import` (P:orders edit) | `{ links?: { productId, presentation?, sku }[] }` | `{ status, number, seller }`. Guarda los vínculos. 409 `unresolved` si todavía falta algo |
| `POST /pedix/inbox/:id/dismiss` (P:orders edit) | | 204 |
| `GET /pedix/links` (P:orders view) | | Artículos vinculados de todas las cuentas |
| `POST /pedix/links/remove` (P:orders edit) | `{ establishmentId, productId, presentation? }` | 204. No cambia los pedidos ya creados |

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
| `GET /documents` (P:documents view) | | `StockDocument[]`: abiertos y últimos 90 días, el más nuevo primero |
| `POST /documents` (P:documents edit; también el de abajo) | `{ requestId, type, fromStoreId?, toStoreId?, orderId?, notes?, items: { sku, quantity }[] }` | `StockDocument` |
| `POST /documents/:id/status` | `{ status: "in_transit" \| "done" \| "cancelled" }` | `StockDocument`. Repetir el estado actual no hace nada |
| `GET /movements?sku=&storeId=` (P:documents o stock view) | | Últimos 100 `Movement` |

`StockDocument`: `{ id, number: "TRA-0001", type, status: "pending" | "in_transit" | "done" | "cancelled", fromStoreId |
null, toStoreId | null, orderId | null, notes | null, createdBy, createdAt, items: { sku, name, quantity }[] }`.
Prefijos: `ING`, `SAL`, `CON`, `TRA`.

`Movement`: `{ id, createdAt, userId, storeId, sku, quantity (con signo), balance, documentId | null, orderId | null }`.

## Códigos impresos

El QR es un enlace, así también lo abre la cámara común del teléfono:
`/escanear?articulo=<sku>`, `/escanear?pedido=<id>`, `/escanear?documento=<id>`.
El código de barras (Code 128) lleva el SKU. Cualquier otro texto leído se busca como `barcode` o SKU de un artículo.
