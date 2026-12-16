# Arquitectura

Gestor de pedidos y stock para varias tiendas. Se usa sobre todo desde el celular, instalado como app (PWA).

```mermaid
flowchart LR
  phone["Celular / PC<br/>PWA en React"] -->|HTTPS| traefik["Traefik<br/>pedidos.lsuarez-tools.com"]
  pedix["Cuentas de Pedix (Pub/Sub)"] -->|"un solo webhook"| traefik
  subgraph KVM["KVM de Hostinger · docker compose"]
    traefik -->|"todo lo demás"| web["web<br/>nginx + estáticos"]
    traefik -->|"/api, /health, /webhooks"| app["app<br/>Fastify + Drizzle"]
    app --> db[("db<br/>PostgreSQL 17")]
  end
  github["GitHub Actions"] -->|"push a main"| KVM
```

## Carpetas

```text
apps/
├─ api/                       API: Node 24 ejecuta TypeScript directo, sin compilar
│  ├─ src/
│  │  ├─ server.ts            Arranque: migraciones, primer administrador, escucha
│  │  ├─ config.ts            Variables de entorno validadas
│  │  ├─ db/schema.ts         Todas las tablas
│  │  ├─ seed.ts              Datos de muestra (solo en la PC)
│  │  └─ modules/
│  │     ├─ manager/          El gestor: auth, catalog, orders, documents, stock
│  │     └─ pedix/            Webhook de Pedix: guarda lo que llega y lo pasa al vendedor de cada cuenta
│  ├─ migrations/             SQL generado por Drizzle; se aplica solo al arrancar
│  └─ test/                   Vitest con un Postgres embebido (PGlite)
└─ web/                       Front: React 19, Vite, Tailwind, shadcn, KokonutUI
   └─ src/
      ├─ api/                 Cliente de la API y tipos
      ├─ lib/                 Reglas compartidas: stock, pedidos, códigos, sesión, formato
      ├─ components/          ui (shadcn), kokonutui, domain (tarjetas, QR, impresión), scanner, layout
      └─ features/            Una carpeta por pantalla: today, orders, scan, stock, documents, sellers, reports, settings…
docs/api-contract.md          Contrato entre front y API, con las reglas de stock
docker-compose.yml            Los tres contenedores del KVM
.github/workflows/deploy.yml  Tests y deploy en cada push a main
```

## Datos

```mermaid
erDiagram
  SELLERS }o--o{ STORES : "descuenta de (en orden)"
  STORES ||--o{ STOCK : tiene
  PRODUCTS ||--o{ STOCK : "físico por tienda"
  SELLERS ||--o{ SALES_ORDERS : vende
  STORES ||--o{ SALES_ORDERS : "sale de"
  SALES_ORDERS ||--|{ SALES_ORDER_ITEMS : contiene
  STOCK_DOCUMENTS ||--|{ STOCK_DOCUMENT_ITEMS : contiene
  SALES_ORDERS |o--o{ STOCK_DOCUMENTS : "motiva traslados"
  STOCK_DOCUMENTS |o--o{ STOCK_MOVEMENTS : genera
  SALES_ORDERS |o--o{ STOCK_MOVEMENTS : genera
  USERS ||--o{ SESSIONS : abre
```

`orders`, `order_items` y `pedix_events` son la bandeja del webhook de Pedix, separada de los pedidos del gestor
(`sales_orders`) para que una reentrega no pise lo que editó el equipo.

## Cómo se mueve el stock

| Momento | Físico | Reservado |
|---|---|---|
| Entra un pedido | igual | sube |
| Se despacha o se entrega | baja | baja |
| Se cancela antes de salir | igual | baja |
| Se cancela después de salir | vuelve | igual |
| Traslado creado → despachado → recibido | baja en el origen al despachar, sube en el destino al recibir | sube en el origen hasta despachar |

- **Disponible = físico − reservado.** Si da negativo, es lo que falta para cumplir los pedidos de esa tienda.
- El reservado se calcula con los pedidos y traslados abiertos: no se guarda, así que no se puede desincronizar.
- Todo cambio del físico pasa por `applyMovements` (`apps/api/src/modules/manager/stock.ts`), que además escribe el historial.
- La base no permite un físico negativo.

## Códigos

Cada artículo, pedido y documento tiene un QR que es un enlace a `/escanear`: lo abre el lector de la app o la cámara
común del celular. La etiqueta del artículo lleva también un código de barras con el SKU, para pistolas lectoras. El
código de fábrica de cada artículo también sirve.

## Usuarios y secretos

- El registro es abierto, pero nadie entra hasta que un administrador lo aprueba en Configuración → Usuarios.
- Permisos por módulo y por usuario (Pedidos, Stock, Precios, Documentos, Vendedores, Reportes): sin acceso, ver o
  editar. Los elige un administrador en Configuración → Usuarios; al aprobar un registro, empieza sin ninguno. La API
  los exige en cada ruta (`modules/manager/permissions.ts`) y el front esconde el menú y los botones
  (`lib/permissions.ts`). El administrador puede todo; usuarios y tiendas siguen siendo solo suyos.
- En el repo no hay credenciales: en producción salen de los Secrets de GitHub y en la PC, de `apps/api/.env` (ignorado por git).

## Pedix, con una o varias cuentas

Un solo webhook recibe los pedidos de todas las cuentas. `modules/pedix/orders.repository.ts` guarda el mensaje y
`modules/pedix/inbox.ts` lo pasa al gestor con `createOrder`:

1. `establishmentId` del mensaje → vendedor con esa cuenta (Configuración → Pedix).
2. `productId` (y presentación) → SKU, por el vínculo de esa cuenta o por código igual.
3. Si falta algo, el pedido espera en "Pedidos de Pedix por resolver" (pantalla Pedidos) y entra al completarlo.

Pendiente: aplicar al gestor los cambios y cancelaciones que mande Pedix (falta confirmar sus `eventType`), leer el
catálogo de cada cuenta y, con eso, recuperar la pantalla de Alertas (`features/alerts`), que hoy está sin enlazar.
