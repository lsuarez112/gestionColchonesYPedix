# Instructivo: integración webhook Pedix → Gestor de ventas

> Pegá este archivo como `CLAUDE.md` (o `docs/PEDIX.md`) en el repo y arrancá Claude Code con:
> **"Leé PEDIX.md y CLAUDE.md. Empezá por la Fase 0 (plan) y esperá mi OK antes de la Fase 1."**

## 1. Objetivo

Recibir en tiempo real los pedidos que entran a la tienda **Colchones y Hogar Córdoba** (Pedix) en un servicio propio hosteado en la KVM 2 de Hostinger, guardarlos de forma idempotente y dejarlos listos para procesar en el gestor de ventas. Además, sincronizar el catálogo de productos desde la API pública de Pedix.

## 2. Cómo funciona la integración (fuente: documentación técnica de Pedix)

- Pedix publica un mensaje en **Google Cloud Pub/Sub** cuando se genera un pedido. Pub/Sub hace **push (POST)** a nuestro endpoint REST HTTPS.
- Cuerpo del POST (formato estándar de push de Pub/Sub): `{ message: { data: <base64>, attributes, messageId, ... }, subscription }`.
- `message.data` en base64 → decodificar → JSON:
  ```
  { accountDetails, beforeData, afterData, integration }
  ```
  El pedido completo está en **`afterData`**. `message.attributes` trae `provider`, `eventType`, `topic`, `documentId`, `establishmentId`.
- Estructura de `afterData` (ejemplo de la doc): `id` (número), `created`, `deliveryCost`, `establishmentId`, `finalAmount`, `totalAmount`, `paymentMethod`, `isDelivery`, `coupon.discount`, `observations`, `personalInformation {name, phone, address}`, `cartItems[] { id, productId, productName, price, qty, details, observations, selectedOptions[] { option.id, items[] { id, name, price, quantity } }, selectedPresentation }`.
- `paymentMethod`: `CASH`, `CARD`, `TRANSFER`, `MERCADOPAGO`, `MERCADOPAGO_LINK`, `UALA_LINK`, `ZENRISE_LINK`, `DINELCO_LINK`, `OTHER` o el nombre de un medio propio de la tienda.
- **Autenticación obligatoria**: Pub/Sub manda un JWT en `Authorization: Bearer <token>`. Se valida con `google-auth-library` (`OAuth2Client.verifyIdToken`) con un `audience` que definimos nosotros y comprobando `email_verified`.
- El endpoint debe ser **idempotente** (entrega *at-least-once*).
- **API de catálogo** (pública, sin auth). Solo existe el ambiente de desarrollo por ahora:
  `https://southamerica-east1-comprarporwhatsapp-develop.cloudfunctions.net/pedixappApi-v1/establishments/<ESTABLISHMENT_ID>/catalog`
  Producción: URL e ID de tienda todavía por confirmar con Pedix.
- Pedix avisa que la plataforma es nueva y las APIs pueden cambiar → aislar todo el contacto con Pedix en un módulo propio.

## 3. Lo que confirmó Pedix (28/12/2026)

- **Audience**: `colchones-y-hogar` (el nombre de la integración, no la URL). **Emisor**: `https://accounts.google.com`.
- **Service account**, la misma para todas las cuentas: `comprarporwhatsapp-19eb8@appspot.gserviceaccount.com`.
- **establishmentId** de Colchones y Hogar Córdoba: `JMnIks6JiZ69IPjNGEIv`. Los de las otras cuentas los pasan con el link de cada tienda.
- **Plazo para responder**: 10 segundos. **Reintentos**: 5 en total, con esperas de 10 a 600 segundos. Después queda hasta 31 días en su dead-letter topic y lo reenvían si se lo pedimos.
- **Eventos**: `create`, `update` y `delete`. Una cancelación es un `update` con `afterData.status` en `canceled`.
- **Pago**: solo `paymentStatus: PAID` es pagado. Con link de pago el pedido nace en `PENDING` y se confirma en un `update`.
- **Repetidos**: se descartan por `messageId`; el pedido se identifica por `attributes.documentId`.
- **Precios**: se cobra `finalAmount`. Cómo se lee cada precio está en `docs/api-contract.md`, y su ejemplo, en `apps/api/test/ejemplos.ts`.

Falta: URL de producción del catálogo.

## 4. Stack y decisiones

- **TypeScript + Node.js + Fastify** (mi stack habitual), validación de payload con **zod**.
- **PostgreSQL** (contenedor) con migraciones; ORM liviano o `postgres`/`kysely`, a elección, pero justificá la decisión en el plan.
- **Docker Compose** en la KVM, con **Caddy** como reverse proxy y HTTPS automático (Let's Encrypt).
- Dominio: subdominio de `lsuarez-tools.com` (ej. `gestor.lsuarez-tools.com`), **fuera de la ruta `/demos`**. No usar `gestion-servirepo.tech` (es de ServiRepo).
- Secretos solo por variables de entorno (`.env` fuera de git, `.env.example` versionado).

## 5. Estructura sugerida

```
src/
  server.ts                  # bootstrap Fastify
  config.ts                  # env validadas con zod
  modules/pedix/
    webhook.route.ts         # POST /webhooks/pedix
    verifyPubSubJwt.ts       # validación del JWT
    decodeMessage.ts         # base64 → JSON + zod
    orders.repository.ts     # persistencia idempotente
    catalog.client.ts        # cliente de la API de catálogo
    catalog.sync.ts          # job periódico
    types.ts                 # tipos del payload
  jobs/processOrders.ts      # procesa pedidos pendientes
migrations/
docker-compose.yml
Caddyfile
```

## 6. Fases (trabajar de a una, con commit por fase)

### Fase 0 — Plan
Revisá el repo, proponé estructura, esquema de BD y lista de tareas. **Esperá mi OK.**

### Fase 1 — Endpoint + validación
- `POST /webhooks/pedix` y `GET /health`.
- `verifyPubSubJwt`: extraer Bearer, `verifyIdToken({ idToken, audience: PUBSUB_AUDIENCE })`, exigir `email_verified === true` **y** `claims.email === PUBSUB_SERVICE_ACCOUNT_EMAIL`. Si falla: **responder 401/400 y cortar el flujo** (el ejemplo de la doc de Pedix no hace `return` tras el error; no copiar ese bug).
- Decodificar `message.data`, validar con zod, extraer `afterData`.
- Responder **2xx rápido**; nada de lógica pesada en el request.

### Fase 2 — Persistencia idempotente
- Tabla `pedix_events`: `id`, `message_id`, `event_type`, `establishment_id`, `document_id`, `payload` (jsonb crudo completo), `received_at`, `status` (`pending|processed|failed`), `error`.
- Tabla `orders`: `establishment_id` + `pedix_order_id` con **UNIQUE**, monto, método de pago, datos del cliente, `is_delivery`, `created_at_pedix`, `raw` jsonb.
- Tabla `order_items` (con `selected_options` jsonb).
- Insertar con `ON CONFLICT DO NOTHING` / upsert. Reentregas del mismo pedido no deben duplicar nada ni fallar.
- Guardar siempre el payload crudo, aunque el parseo falle (para reprocesar).

### Fase 3 — Procesamiento asíncrono
- El webhook solo guarda y responde 200. Un worker/job toma `pending` y los procesa (punto de extensión hacia el gestor de ventas; dejar la interfaz definida, sin inventar reglas de negocio).
- Reintentos con backoff y estado `failed` visible.

### Fase 4 — Catálogo
- `catalog.client.ts` con la URL base configurable por env (`PEDIX_CATALOG_BASE_URL`, `PEDIX_ESTABLISHMENT_ID`).
- Sync periódico a tablas propias; mapear por `productId`. Inspeccioná la respuesta real del endpoint de desarrollo y modelá los tipos a partir de ella.

### Fase 5 — Despliegue en la KVM
- `Dockerfile` multi-stage, `docker-compose.yml` (app, postgres, caddy) con `restart: unless-stopped` y volumen para Postgres.
- `Caddyfile` con el subdominio y proxy a la app.
- DNS: registro A del subdominio hacia la IP de la KVM (lo hago yo).
- Firewall (ufw): solo 22, 80 y 443.
- Script de backup de Postgres (`pg_dump` programado).

### Fase 6 — Pruebas
- Tests unitarios: decode, zod, idempotencia (mismo mensaje dos veces → una fila).
- Script `scripts/send-test-order.ts` que arma un `afterData` de ejemplo (el de la doc), lo codifica en base64 y hace POST al endpoint local. Con `NODE_ENV=development` y `SKIP_JWT_VERIFY=true` **solo en local**; esa bandera debe ser ignorada en producción (fallar al arrancar si está activa con `NODE_ENV=production`).
- Probar contra el ambiente de prueba de Pedix cuando esté disponible.

## 7. Criterios de aceptación

- [ ] Un POST con JWT inválido o ausente es rechazado y no toca la BD.
- [ ] El mismo pedido enviado 3 veces genera exactamente 1 `order`.
- [ ] El webhook responde en < 1 s aunque el procesamiento falle.
- [ ] El payload crudo queda guardado siempre.
- [ ] HTTPS válido en el subdominio (no autofirmado).
- [ ] Sin secretos en el repo; `.env.example` completo.
- [ ] README con cómo correr local, variables de entorno y cómo desplegar.

## 8. Reglas de trabajo para Claude Code

- Una fase por vez; commit al terminar cada una; no avances sin mi OK después del plan.
- Si falta un dato de Pedix, **preguntá o dejá un `TODO(pedix)`**; no inventes eventTypes, URLs ni IDs.
- No loguees datos personales de clientes (nombre, teléfono, dirección) en texto plano; en logs usá `pedix_order_id` y `message_id`.
- No instales dependencias innecesarias; justificá cada una en el plan.
- Todo el contacto con Pedix queda detrás de `modules/pedix/`, para absorber cambios futuros de la API.