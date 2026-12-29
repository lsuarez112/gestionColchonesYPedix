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
administrador no se le aplican. Módulos: `orders`, `fulfillment`, `cancel`, `payments`, `stock`, `prices`,
`documents`, `sellers`, `reports` (este último solo `view`; `fulfillment` y `cancel` son acciones: solo `edit`).
Pedidos se reparte: `orders` es verlos y cargarlos o editarlos; `fulfillment`, confirmar, despachar, entregar y emitir
el remito; `cancel`, cancelarlos; `payments`, los links de pago. Sin el nivel que pide una ruta: 403 `forbidden`. En las tablas, (P:módulo) = nivel que pide la ruta.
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
| `POST /auth/tours` | `{ seen?: sección, off?: boolean }` | `{ off, seen }`: los tutoriales de la propia cuenta. `seen` suma una sección recorrida; `off: true` no los abre más solos |
| `POST /auth/preferences` | `{ separateLines: boolean }` | `{ separateLines }`: al cargar un pedido, un artículo repetido va en otro renglón en vez de sumar cantidad |
| `GET /users` | | `User[]`. Sin ser administrador, de los demás solo llega `{ id, name, role, status }` |
| `PATCH /users/:id` (A) | `{ status?, role?, permissions?, sellerId?, seesUnassigned?, password? }` | `User`. Desactivar o cambiar la clave cierra sus sesiones. Un admin no puede quitarse el rol ni desactivarse |

`User`: `{ id, name, email, role: "admin" | "operations", status: "pending" | "active" | "disabled", permissions, lastSeenAt, createdAt }`.
`sellerId`: el único vendedor cuyos pedidos ve y toca (`null`, todos; al administrador no se le aplica). Alcanza a pedidos,
bandeja y vínculos de Pedix, links de pago y vendedores: lo de otro da 404. Stock y documentos son de todos. `seesUnassigned` (`true` de entrada): con un
vendedor asignado, también ve y toca los pedidos que no tienen vendedor.

`permissions`: `{ orders?: "view" | "edit", fulfillment?: "edit", cancel?: "edit", payments?: "view" | "edit", stock?: …, prices?: …, documents?: …, sellers?: …, reports?: "view" }`; `none`
no se guarda. Un registro aprobado empieza sin ningún módulo.

El primer administrador se crea al arrancar con `ADMIN_EMAIL` y `ADMIN_PASSWORD` si no hay ningún administrador.

## Tiendas y vendedores

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /stores` | | `Store[]` |
| `POST /stores` (A) · `PATCH /stores/:id` (A) | `{ name, address?, active? }` | `Store` |
| `DELETE /stores/:id` (A) | | 204. 409 `in_use` si tiene pedidos o documentos (se desactiva) o es la única de un vendedor |
| `GET /sellers` | | `Seller[]` |
| `POST /sellers` (P:sellers edit) · `PATCH /sellers/:id` (P:sellers edit) | `{ name, publicName?, zone?, contactName?, phone?, series?, color?, storeUrl?, adminUrl?, storeIds, pedixEstablishmentId? }`; `PATCH` también `active?` | `Seller`; `PATCH` suma `cancelledOrders`. Al cargar `pedixEstablishmentId`, los pedidos de esa cuenta que habían entrado sin vendedor pasan a ser suyos. `active: false` pide además P:cancel edit y cancela sus pedidos `pending` y `confirmed` (los despachados siguen). 409 `account_taken` si otro vendedor ya tiene esa cuenta |
| `DELETE /sellers/:id` (P:sellers edit) | | 204. 409 `in_use` si tiene pedidos |

`Store`: `{ id, name, address, active }`. `Seller`: `{ id, name, publicName (vacío: se usa `name` en los mensajes a clientes), zone, contactName, phone, series (1–5),
color (`#rrggbb`; null: el de `series`) | null, storeUrl, adminUrl, storeIds, pedixEstablishmentId | null, active, connection: "ok", minutesSinceRead: 0 }`. Los dos últimos son fijos hasta vincular Pedix.
`id` es texto (slug del nombre, único). `storeIds` tiene al menos una tienda; la primera es la preferida.

## Artículos

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /products` | | `Product[]`. Todos lo leen; `price` llega en `null` sin `prices view` ni `orders edit` |
| `POST /products` (P:stock edit) | `{ sku, name, price?, barcode?, minStock?, description?, categoryId?, variants? }` | `Product`. Mandar `price` pide `prices edit`; sin precio queda en 0. 409 si el SKU o el código ya existen |
| `PATCH /products/:sku` | `{ name?, price?, barcode?, minStock?, description?, categoryId?, active?, photos?, variants? }` | `Product`. `price` pide `prices edit`; lo demás, `stock edit`. `photos` son los ids que quedan, en orden (la primera es la portada); las que faltan se borran. 409 `photos_changed` si alguno ya no está. `variants` es la lista entera, en orden: `{ id?, name, price?, active? }[]` (`price` null: el del artículo; sin mandarlo queda el que tenía; cambiarlo pide `prices edit`) (sin `id`, una nueva; las que faltan se borran). 409 `variant_in_use` si se quita una que ya está en pedidos (se desactiva) y `variants_changed` si un `id` no es del artículo |
| `POST /products/:sku/photos` (P:stock edit) | la imagen, con `Content-Type: image/jpeg` o `image/webp`, hasta 2 MB | `{ id }`. Queda al final. 409 `too_many_photos` si ya tiene 3 |
| `POST /photos/:id/thumbnail` (P:stock edit) | la misma foto, chica, en el mismo formato, hasta 100 KB | 204. 404 si ya tiene. La app sube las fotos en 4:3: hasta 1200×900 y la chica de 480×360 |
| `GET /photos/:id` | `?size=small` | La imagen. No cambia nunca: se guarda en el navegador. `small` es la chica, o la grande si no tiene |
| `GET /categories` | | `Category[]`: `{ id, name }` |
| `POST /categories` · `PATCH /categories/:id` (P:stock edit) | `{ name }` (hasta 60) | `Category`. 409 si ya hay otra con ese nombre |
| `DELETE /categories/:id` (P:stock edit) | | 204. Sus artículos quedan sin categoría |

`Product`: `{ sku, name, price, barcode, minStock, active, description, categoryId | null, photos: id[], variants: { id, name, price | null, active, stock }[], stock: { storeId, onHand, reserved }[] }`. `minStock` es por
tienda. El SKU no se cambia; va en mayúsculas, sin espacios: `[A-Z0-9._-]{1,40}`. `barcode` es el código de fábrica.
Ni un SKU puede ser igual al `barcode` de otro artículo, ni al revés.

Las variantes son versiones del artículo que se eligen al vender (con esquineros, otra tela): comparten su SKU, su
código de barras, y cada una tiene su stock (`variants[].stock`, igual que el del artículo). El `stock` del artículo es la
suma; si es mayor que la de sus variantes, la diferencia es lo que todavía no se repartió (lo que había antes de
crearlas) y se reparte con un conteo. Sin variantes, el stock es del artículo. El precio es el del artículo salvo que la variante tenga uno propio (una con
detalles, más barata), que es el que toma el renglón al venderla. Los renglones de pedidos y documentos y los movimientos llevan `variantId`
(null: el artículo solo, o lo que no se repartió). Una variante con pedidos o movimientos no se borra (409
`variant_in_use`): se desactiva. Nombres distintos dentro del artículo (sin importar
mayúsculas), hasta 30. Desactivada no se ofrece en pedidos nuevos.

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
| `GET /orders` (P:orders o reports view) | `?after=<id>` | `Order[]`: los abiertos y los de los últimos 90 días, el más nuevo primero. Con `after`, solo los de `id` mayor |
| `GET /orders/latest` (P:orders view) | | `{ order, inbox }`: mayor `id` de los pedidos y de la bandeja de Pedix por resolver (0 si no hay). La app lo consulta cada 20 s para avisar de los nuevos |
| `POST /orders` (P:orders edit; también `PATCH`) | `{ requestId, sellerId, storeId?, customerName, customerPhone, customerDni?, customerEmail?, customerAddress, deliveryMethod, paymentMethod, deliveryDate?, deliverySlot?, notes?, deliveryNote?, shippingCost?, shippingFree?, items }`; cada renglón acepta `details?` y `bonus?` (no se cobra). El mismo artículo puede ir en varios renglones; `shippingFree` deja el envío en 0 | `Order` |
| `PATCH /orders/:id` | los mismos campos salvo `requestId`, más `claimedBy` e `itemsBefore` | `Order`. `itemsBefore`: los renglones que tenía al abrirlo; si ya cambiaron, 409 `order_changed`. `items` y `storeId` solo antes de salir (409). `sellerId`: se puede cambiar también en los de Pedix; no en los cancelados, a uno desactivado ni a uno que ya tiene ese número de Pedix (409 `external_ref_taken`) |
| `POST /orders/:id/status` (P:fulfillment edit; para `cancelled`, P:cancel edit) | `{ status }` | `Order`. Repetir el estado actual no hace nada |
| `POST /orders/:id/remito` (P:fulfillment edit) | | `Order`. Emite el remito una sola vez |

Un vendedor desactivado no recibe pedidos: `POST /orders` da 409 `seller_inactive` y los de Pedix esperan en la bandeja
hasta reactivarlo.

Sin `storeId`, se elige la primera tienda del vendedor que cubra todo con lo disponible; si ninguna cubre, la preferida.
Sin vendedor, se elige entre todas las activas.

`sellerId: null` es un pedido sin vendedor. En `POST` hay que mandarlo explícito: si falta, 400. Se le puede poner uno después.

`Order`: `{ id, number: "#0001", sellerId | null, storeId, source: "manual" | "pedix", externalRef, createdAt, customerName,
customerPhone, customerDni | null (7 u 8 números, sin puntos), customerEmail | null, customerAddress | null, deliveryMethod: "delivery" | "pickup", paymentMethod: "bank_transfer" |
"mercado_pago" | "credit_card" | "cash_on_delivery" | "other", status, total (artículos no bonificados + envío + `adjustment`), adjustment, shippingCost, shippingFree, externalTotal | null (el total que informó
Pedix), externalPaymentMethod | null, externalPaymentStatus | null, externalPaid (lo cobrado por Pedix), externalCancelledAt | null, deliveryNote | null (indicaciones para entregar; en Pedix, lo que escribió el cliente y los `customFields` de la tienda, uno por renglón), externalUrl | null (el pedido en Pedix), items: { sku, variantId | null, name, variant, price, quantity, details | null }[], claimedBy |
null, notes | null (solo del equipo), deliveryDate | null, deliverySlot | null, stockOut: boolean, remito: { number, issuedAt } | null }`.
`stockOut` = la mercadería ya salió. Un SKU aparece una vez por variante (y una sin ninguna): en `items` del cuerpo,
`variantId` opcional, que tiene que ser del mismo artículo (400 si no). `name` y `variant` son los del momento de la
venta: renombrar después no cambia el pedido.

## Pedix (multicuenta)

Todas las cuentas mandan sus pedidos a `POST /webhooks/pedix` (fuera de `/api`, con el JWT de Google). El pedido va al
vendedor cuyo `pedixEstablishmentId` es igual al `establishmentId` del mensaje; si no es de ninguno, entra sin vendedor. Cada renglón se busca por el vínculo
guardado para esa cuenta (`productId` + presentación) y, si no hay y no trae presentación, por el `sku` de Pedix (el de la presentación, si tiene) o,
sin presentación, por SKU igual a `productId`. Una opción cuyo `sku` está en el catálogo entra como otro renglón y baja su stock; las demás se suman al precio.

El pedido se identifica por `establishmentId` + `attributes.documentId`. Precio: el de la presentación si tiene, y `priceDiscount` si viene. El total es
siempre `finalAmount`: la diferencia con artículos y envío (cupón, promociones, recargos) queda en `adjustment`, y su detalle en `notes`.

`eventType`: `create`, `update` o `delete`. Si el pedido ya está en el gestor, un cambio actualiza `externalTotal`, `externalPaymentStatus`,
`externalPaymentMethod` y `externalPaid`; no toca artículos ni cliente. Cancelado (`status: canceled`) o borrado: se cancela si no salió; si salió, solo
queda `externalCancelledAt`. Un `create` nunca pisa un pedido que ya está. Un `update` crea el pedido que falte, salvo que tenga más de 7 días.

Respuesta 200: `{ result, message, messageId, pedixOrderId, gestor }`, o `result: "failed"` con `error` si no se pudo leer.

- `result`: `created`, `updated`, `duplicate`, `outdated` o `failed` (qué pasó con el mensaje).
- `gestor.status`: `imported` (pedido creado; `seller` es `null` si entró sin vendedor), `existing` (ya estaba),
  `cancelled` (`number: null` si nunca entró; `shipped` si ya había salido y sigue abierto), `unresolved` (falta un dato, en `problems`) o
  `dismissed` (lo descartó el equipo, o es un cambio en un pedido viejo).

Lo que queda `unresolved` se reintenta solo al guardar la cuenta de un vendedor, vincular un artículo o dar de alta uno.

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /pedix/inbox` (P:orders view) | `?after=<id>` | `{ orders, unreadable, accounts }`: pedidos por resolver (hasta 100), mensajes ilegibles de los últimos 7 días y cuentas que mandaron pedidos y no son de ningún vendedor |
| `POST /pedix/inbox/:id/import` (P:orders edit) | `{ links?: { productId, presentation?, sku, variantId? }[] }` | `{ status, number, seller }`. Guarda los vínculos. 409 `unresolved` si todavía falta algo |
| `POST /pedix/inbox/:id/dismiss` (P:orders edit) | | 204 |
| `GET /pedix/messages` (P:orders view) | uno de `?order=<id del pedido>`, `?inbox=<id de la bandeja>` o `?event=<id del mensaje ilegible>` | `{ id, eventType, receivedAt, error, json }[]`, el más nuevo primero (hasta 20). `json` es el mensaje entero como texto, con `message.data` decodificado. `accountDetails` e `integration` solo los ve un administrador |
| `POST /pedix/links` (P:orders edit) | `{ links: { establishmentId, productId, presentation?, sku, variantId? }[] }` | `{ imported }`: los números de los pedidos en espera que se crearon. No hace falta mandar todos los que faltan. 404 si ese producto no está en ningún pedido por resolver |
| `GET /pedix/links` (P:orders view) | | Artículos vinculados de todas las cuentas |
| `POST /pedix/links/remove` (P:orders edit) | `{ establishmentId, productId, presentation? }` | 204. No cambia los pedidos ya creados |
| `POST /pedix/simulate` (A) | un pedido de Pedix, `{ afterData }` o el push entero de Pub/Sub | Lo mismo que el webhook. Pasa por su mismo camino, salvo la firma de Google. El número queda como `PRUEBA-…`, así no tapa al verdadero |
| `POST /pedix/simulate/clear` (A) | | `{ deleted, kept }`. Borra las pruebas; conserva las que movieron stock, tienen un link de pago o un traslado |

## Links de pago (Mercado Pago)

Un link cobra un monto fijo con Checkout Pro (vía Orders API), en la cuenta de `MERCADOPAGO_ACCESS_TOKEN`. `total` = `amount` más
`surchargePercent`. `installments` es el máximo de cuotas: Mercado Pago no permite fijar una cantidad exacta.
`interestFree`: `none` (el cliente paga la financiación), `upTo` (todas sin interés, hasta `installments`) u `only` (sin interés
solo en `installments`). Mercado Pago no acepta una lista suelta de cuotas ("3 y 6").

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /payments/plans` (P:payments view) | | `PaymentPlan[]`: `{ id, name, installments (1 a 36), surchargePercent (0 a 200), interestFree }` |
| `POST /payments/plans`, `PATCH /payments/plans/:id` (A) | `{ name, installments, surchargePercent, interestFree? }` | `PaymentPlan` |
| `DELETE /payments/plans/:id` (A) | | 204. Los links ya generados no cambian |
| `GET /payments/modes` (P:payments view) | | `{ live, test }`: con qué credenciales de Mercado Pago cuenta |
| `GET /payments/return/:requestId` (sin sesión) | | `{ title, total, test, status, url }`, para la página `/pago/:requestId` a la que vuelve el cliente. Confirma el pago con Mercado Pago en el momento; `status` suma `processing` |
| `GET /payments/links` (P:payments view) | | `PaymentLink[]`: los que esperan pago y los de los últimos 90 días |
| `POST /payments/links` (P:payments edit; también los de abajo) | `{ requestId, orderId?, title, amount, installments, surchargePercent, interestFree?, expiresInDays (1 a 30), payerEmail, test?, replaces? }`. Mercado Pago exige el correo; no se guarda. `test` (A): con las credenciales de prueba, no cobra de verdad. `replaces`: id del link activo del mismo pedido, que se anula antes de crear este (400 si es de otro pedido, 409 `link_paid` si ya se pagó) | `PaymentLink`. 409 `order_closed` si el pedido está cancelado, 409 `mercado_pago_off` sin credencial, 502 `mercado_pago` si no responde |
| `POST /payments/links/:id/cancel` | | `PaymentLink`: `paid` si justo lo pagaron. 409 `payment_in_process` si se está pagando |
| `POST /payments/links/:id/check` | | `PaymentLink`. Lee la orden de Mercado Pago, por si no llegó el aviso |

`PaymentLink.status`: `active`, `paid`, `refunded` (devuelto o contracargo), `cancelled` o `expired` (se calcula con
`expiresAt`). Pagar un link no cambia el estado del pedido.

`POST /webhooks/mercadopago` (fuera de `/api`): exige la firma `x-signature` (401 si no es válida). Del aviso toma solo el
id y lee la orden de la API de Mercado Pago. Una orden se paga una sola vez.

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
| `POST /documents` (P:documents edit; también el de abajo) | `{ requestId, type, fromStoreId?, toStoreId?, orderId?, notes?, items: { sku, variantId?, quantity }[] }` | `StockDocument` |
| `POST /documents/:id/status` | `{ status: "in_transit" \| "done" \| "cancelled" }` | `StockDocument`. Repetir el estado actual no hace nada |
| `GET /movements?sku=&storeId=` (P:documents o stock view) | | Últimos 100 `Movement`. Con un vendedor asignado, `orderId` es null si el pedido no es suyo |

`StockDocument`: `{ id, number: "TRA-0001", type, status: "pending" | "in_transit" | "done" | "cancelled", fromStoreId |
null, toStoreId | null, orderId | null, notes | null, createdBy, createdAt, items: { sku, variantId | null, name, variant, quantity }[] }`.
De un artículo con variantes a la venta, un ingreso tiene que decir cuál, y lo que no se repartió solo se puede contar
para abajo (400).
Prefijos: `ING`, `SAL`, `CON`, `TRA`.

`Movement`: `{ id, createdAt, userId, storeId, sku, variantId | null, quantity (con signo), balance (de esa variante), documentId | null, orderId | null }`.

## Códigos impresos

El QR es un enlace, así también lo abre la cámara común del teléfono:
`/escanear?articulo=<sku>`, `/escanear?pedido=<id>`, `/escanear?documento=<id>`.
El código de barras (Code 128) lleva el SKU. Cualquier otro texto leído se busca como `barcode` o SKU de un artículo.
