# Gestor de pedidos

Centraliza los pedidos de las tiendas Pedix de Colchones y Hogar. Recibe cada pedido por webhook
(Google Pub/Sub), lo guarda en PostgreSQL de forma idempotente y lo deja disponible para consultar.

Producción: `https://pedidos.lsuarez-tools.com`

| Carpeta | Qué es |
|---|---|
| `apps/api` | API (Node 24 + Fastify + Drizzle). Todo el contacto con Pedix está en `src/modules/pedix/`. |
| `apps/web` | Front en React (Vite + shadcn/Base UI + BKlit UI). Migración en curso: ver `MIGRATION.md`. Datos: `docs/api-contract.md`. |
| `mockup/` | Maqueta estática del front, referencia para la versión en React. |
| `PEDIX_WEBHOOK_INSTRUCTIVO.md` | Cómo funciona la integración y qué falta confirmar con Pedix. |

## Endpoints

| Método y ruta | Qué hace |
|---|---|
| `POST /webhooks/pedix` | Recibe el push de Pub/Sub. 401 sin JWT válido, 400 si no es un push, 204 si quedó guardado. |
| `GET /health` | 200 si el proceso está arriba. |

## Correr en la PC

Requiere Node 24, pnpm y PostgreSQL con una base y un usuario para la app.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # completar DATABASE_URL; para probar sin Pedix, SKIP_JWT_VERIFY=true
pnpm dev                                  # aplica las migraciones y escucha en http://127.0.0.1:3000
```

El front (por ahora con los datos de muestra de `apps/web/src/data/`, sin la API):

```bash
pnpm dev:web                              # http://localhost:5173
```

Mandar un pedido de prueba (con la API corriendo y `SKIP_JWT_VERIFY=true`):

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
| `DATABASE_URL` | PC | Conexión a PostgreSQL. En el servidor la arma `docker-compose.yml`. |
| `POSTGRES_PASSWORD` | Servidor | Contraseña de la base. Solo letras y números. |
| `PUBSUB_AUDIENCE` | Ambos | Audience del JWT acordado con Pedix. |
| `PUBSUB_SERVICE_ACCOUNT_EMAIL` | Ambos | Service account de Pedix que firma el JWT. |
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

- `app` (API): `/health` y `/webhooks/*`, sin clave (Pub/Sub tiene que poder entrar).
- `web` (front, `apps/web/Dockerfile`, nginx): todo lo demás, con la clave de las demos (`demo-auth@file`)
  mientras los datos sean de maqueta. Para sacarla, borrar `demo-auth@file` de las labels de `web`.

Una sola vez:

1. DNS: registro `A` `pedidos` → IP del KVM (hecho).
2. En el KVM, crear la carpeta de apps: `sudo install -d -o deploy -g deploy /srv/apps`
3. En GitHub, cargar los Secrets del repo: `KVM_HOST`, `KVM_USER`, `KVM_SSH_KEY`, `KVM_KNOWN_HOSTS`
   (los mismos que en las demos) y `POSTGRES_PASSWORD`.
4. Cuando Pedix los confirme: `PUBSUB_AUDIENCE` y `PUBSUB_SERVICE_ACCOUNT_EMAIL`, y volver a correr el workflow.

Verificar:

```bash
curl -i https://pedidos.lsuarez-tools.com/health                       # 200
curl -i -X POST https://pedidos.lsuarez-tools.com/webhooks/pedix       # 401
curl -i https://pedidos.lsuarez-tools.com/                             # 401 sin la clave de las demos
```

Y en el celular: abrir `https://pedidos.lsuarez-tools.com`, poner la clave de las demos y entrar con
cualquier contraseña.

Diagnóstico en el servidor: `cd /srv/apps/gestor-pedidos && docker compose ps && docker compose logs --tail=50 app`
