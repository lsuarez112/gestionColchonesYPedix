# Gestor de pedidos

Pedidos y stock de varias tiendas, pensado para el celular: escanear artículos, preparar pedidos, trasladar mercadería
e imprimir etiquetas con QR. Los pedidos de Pedix entran por un solo webhook, para una o varias cuentas: cada una se
vincula a su vendedor en Configuración → Pedix. Falta que Pedix confirme los datos del JWT.

Producción: `https://pedidos.lsuarez-tools.com`

| Dónde | Qué es |
|---|---|
| `docs/arquitectura.md` | Cómo está armado el repo, los datos y el stock. Empezar por acá. |
| `docs/api-contract.md` | Rutas de la API y reglas de negocio. |
| `apps/api` | API (Node 24 + Fastify + Drizzle + PostgreSQL). |
| `apps/web` | Front en React, instalable como app. Convenciones de diseño: `MIGRATION.md`. |
| `PEDIX_WEBHOOK_INSTRUCTIVO.md` | Cómo funciona la integración con Pedix y qué falta confirmar. |

## Correr en la PC

Requiere Node 24 y pnpm. No hace falta instalar PostgreSQL: sin `DATABASE_URL` se usa uno embebido.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # completar ADMIN_EMAIL y ADMIN_PASSWORD; SEED_DEMO=true carga datos de muestra
pnpm dev                                  # API en http://127.0.0.1:3000
pnpm dev:web                              # en otra terminal: la app en http://localhost:5173
```

Desde el celular, en la misma red: `pnpm dev:web --host`. Sin HTTPS el navegador no abre la cámara en vivo; se puede
leer desde una foto o escribir el código. Para empezar de cero, borrar `apps/api/.data`.

Mandar un pedido de prueba (con la API corriendo y `SKIP_JWT_VERIFY=true`; entra al vendedor que tenga la cuenta `establecimiento-de-prueba`):

```bash
pnpm --filter @gestor/api send-test-order          # un pedido nuevo
pnpm --filter @gestor/api send-test-order 1043 3   # el pedido 1043, entregado 3 veces: tiene que quedar una sola fila
```

Tests y tipos (no necesitan PostgreSQL instalado: usan PGlite, un Postgres embebido):

```bash
pnpm test
pnpm typecheck
```

## Variables de entorno

| Variable | Dónde | Para qué |
|---|---|---|
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Ambos | Primer administrador. Solo se usan si todavía no hay ninguno. Contraseña de 10 caracteres o más. |
| `DATABASE_URL` | PC (opcional) | Conexión a PostgreSQL. En el servidor la arma `docker-compose.yml`. |
| `SEED_DEMO` | Solo PC | Carga datos de muestra si la base está vacía. |
| `PUBLIC_URL` | Servidor (fija en `docker-compose.yml`) | Dirección https del gestor. El cliente vuelve ahí (`/pago/…`) después de pagar un link. |
| `MERCADOPAGO_ACCESS_TOKEN` | Ambos (opcional) | Cuenta de Mercado Pago que cobra los links de pago. Vacía: no se pueden generar. |
| `MERCADOPAGO_TEST_ACCESS_TOKEN` | Ambos (opcional) | Access Token de prueba de la misma aplicación. Suma a los administradores el interruptor "Link de prueba", que no cobra de verdad. |
| `MERCADOPAGO_WEBHOOK_SECRET` | Ambos (opcional) | Clave secreta de los Webhooks de Mercado Pago. Vacía: los avisos se rechazan con 401. |
| `POSTGRES_PASSWORD` | Servidor | Contraseña de la base. Solo letras y números. |
| `PUBSUB_AUDIENCE` | Ambos | Audience del JWT acordado con Pedix. |
| `PUBSUB_SERVICE_ACCOUNT_EMAIL` | Ambos | Service account de Pedix que firma el JWT. |
| `WEBHOOK_TEST_TOKEN` | Servidor (opcional) | Acepta pedidos de prueba con `Authorization: Bearer <token>` (Postman). 32+ letras o números. Vacía: apagado. |
| `SKIP_JWT_VERIFY` | Solo PC | Acepta pedidos sin JWT. Con `NODE_ENV=production` la app no arranca si está en `true`. |

Si faltan `PUBSUB_AUDIENCE` o `PUBSUB_SERVICE_ACCOUNT_EMAIL`, la app arranca pero el webhook rechaza
todos los pedidos con 401.

## Base de datos

El esquema está en `apps/api/src/db/schema.ts`. Después de cambiarlo:

```bash
pnpm --filter @gestor/api db:generate   # crea el SQL en apps/api/migrations
```

Las migraciones se aplican solas al arrancar la API.

## Desplegar en el KVM

Cada push a `main` corre los tests y despliega (`.github/workflows/deploy.yml`). Traefik publica los
dos contenedores en el subdominio y pide el certificado:

- `app` (API): `/api/*` (con sesión), `/health` y `/webhooks/*` (Pedix, con el JWT de Google; Mercado Pago, con su firma).
- `web` (front, `apps/web/Dockerfile`, nginx): todo lo demás.

Una sola vez:

1. DNS: registro `A` `pedidos` → IP del KVM (hecho).
2. En el KVM, crear la carpeta de apps: `sudo install -d -o deploy -g deploy /srv/apps`
3. En GitHub, cargar los Secrets del repo: `KVM_HOST`, `KVM_USER`, `KVM_SSH_KEY`, `KVM_KNOWN_HOSTS`
   (los mismos que en las demos), `POSTGRES_PASSWORD`, `ADMIN_EMAIL` y `ADMIN_PASSWORD`.
4. Para probar el webhook desde Postman antes de tener a Pedix: secret `WEBHOOK_TEST_TOKEN` (`openssl rand -hex 24`).
   En la colección, `baseUrl` = `https://pedidos.lsuarez-tools.com` y `webhookToken` = ese valor. Borrarlo después.
5. Cuando Pedix los confirme: `PUBSUB_AUDIENCE` y `PUBSUB_SERVICE_ACCOUNT_EMAIL`, y volver a correr el workflow.
6. Links de pago: en [Tus integraciones](https://www.mercadopago.com.ar/developers/panel/app), dentro de una aplicación de
   Checkout Pro (vía Orders API):
   - Credenciales: el Access Token va en el secret `MERCADOPAGO_ACCESS_TOKEN`.
   - Webhooks: URL `https://pedidos.lsuarez-tools.com/webhooks/mercadopago`, evento "Order (Mercado Pago)". La clave secreta que
     genera va en `MERCADOPAGO_WEBHOOK_SECRET`. Volver a correr el workflow y probar con "Simular notificación" (200).
   - Para probar pagos sin cobrar: el Access Token del entorno Prueba va en `MERCADOPAGO_TEST_ACCESS_TOKEN`, y la misma URL y evento
     de Webhooks, también en Prueba. En la PC no llegan los avisos: usar "Verificar el pago" en el link.

Verificar:

```bash
curl -i https://pedidos.lsuarez-tools.com/health                       # 200
curl -i -X POST https://pedidos.lsuarez-tools.com/webhooks/pedix       # 401
curl -i -X POST https://pedidos.lsuarez-tools.com/webhooks/mercadopago # 401
curl -i https://pedidos.lsuarez-tools.com/api/orders                   # 401
curl -i https://pedidos.lsuarez-tools.com/                             # 200 (el front)
```

Y en el celular: abrir `https://pedidos.lsuarez-tools.com`, entrar con el administrador e instalarla desde el menú del
navegador ("Agregar a pantalla de inicio").

Diagnóstico en el servidor: `cd /srv/apps/gestor-pedidos && docker compose ps && docker compose logs --tail=50 app`
