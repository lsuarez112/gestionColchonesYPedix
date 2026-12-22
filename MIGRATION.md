# Migración del mockup a React (`apps/web`)

> La migración terminó y la app usa datos reales. Este documento queda como guía de diseño y convenciones; la
> arquitectura está en `docs/arquitectura.md`.

El mockup (`mockup/`) es referencia de **qué** tiene cada pantalla (funciones, bloques, datos, flujo), no de cómo se ve.
Lo visual sigue la dirección de abajo. Si se quita o cambia una función del mockup, se anota en la tabla.
Las críticas ya decididas están en `mockup/critica.md`: aplicarlas, no repetir los problemas del mockup.

```bash
pnpm dev:web                                          # http://localhost:5173
pnpm --filter @gestor/web typecheck                   # tipos
pnpm --filter @gestor/web lint                        # lint (ignora el código de registros)
pnpm --filter @gestor/web build                       # build de producción
pnpm --filter @gestor/web screenshot hoy salida.png --mobile --dark --full   # captura (ruta sin "/")
WEB_URL=http://localhost:5180 pnpm --filter @gestor/web screenshot hoy salida.png   # contra otro servidor
# las capturas entran con sesión; --sin-sesion para capturar Ingresar
```

## Stack

Vite 8 · React 19 · TypeScript · Tailwind v4 (config en `src/index.css`) · shadcn **base-nova (Base UI, no Radix)** ·
Motion (`motion/react`, con `LazyMotion` + `m`) · React Router 8 · TanStack Table v9 · BKlit UI (gráficos) · KokonutUI (fondo).

## Convenciones

- **Código en inglés**: archivos, componentes, funciones, props, tipos, claves de JSON y tokens/clases CSS.
  **Textos de la interfaz en español** (salen de `src/data/*.json`). Rutas en español (las ve el usuario: `/pedidos`).
  Comentarios en español, como en `apps/api`.
- Claves de datos iguales a `apps/api` (`customerName`, `paymentMethod`, `status: "pending"`…). Contrato: `docs/api-contract.md`.
- Base UI usa `render` en lugar de `asChild`: `<DropdownMenuTrigger render={<Button variant="outline" />}>`.
  Un `Button` que se dibuja como enlace lleva **`nativeButton={false}`**: `<Button nativeButton={false} render={<Link to="/x" />}>`.
- `Select` de Base UI: `SelectValue` muestra el valor crudo (`"pending"`) salvo que el `Select` reciba `items`
  (`items={[{ value: "pending", label: "Por confirmar" }]}`) o que `SelectValue` reciba un render con el rótulo.
- TanStack Table v9: el estado se lee con `table.state` (no existe `table.getState()`).
- Si la fila entera abre algo y la primera celda tiene su propio botón, ese botón hace `e.stopPropagation()`.
- Datos con `use()` dentro de Suspense: `const orders = use(getOrders())` (cada `get*` devuelve siempre la misma promesa).
  La página ya está dentro de un `<Suspense>` del shell.
- Importes con `formatCurrency` (completo) en tablas e indicadores; `formatCurrencyCompact` solo dentro de gráficos.
  Un dato que no se pudo leer (tienda sin conexión) es `<MissingValue>` (guion), nunca 0.
- Iconos: solo `lucide-react`; el grosor lo fija el CSS (`--icon-stroke`), no pasar `strokeWidth`.
- **Navegar ≠ actuar.** Ir a otra pantalla o al detalle es un `Button variant="link"` (o un `<Link>`); las acciones
  (Avisar, Probar conexión, Abrir en Pedix, Lo tomo) son botones con su intención.
- **Una sola estructura de tarjeta: `ContentCard`** (el pie aparece solo si tiene enlace, nota o acciones) (`src/components/domain/content-card.tsx`): encabezado (título,
  descripción, `headerAction`), cuerpo dentro de `ScrollArea` (alto máximo `max-h-80`; `bodyClassName="max-h-none"`
  para gráficos) y pie de alto fijo (`h-12`) con separador que deja margen a los costados. En el pie, `to` + `linkLabel`
  es la navegación (botón de tipo link, a la izquierda) y `actions` son botones (a la derecha). La leyenda va fija entre
  cuerpo y pie (`legend`), no se va con el scroll. `StatCard` es un `ContentCard size="sm"`. Ninguna tarjeta arma su
  propio encabezado o pie.
- **Tarjetas translúcidas**: `bg-panel` (la tarjeta al 40 %, la opacidad del aviso de tienda sin conexión de Hoy): deja
  pasar las líneas del fondo. Lo usan `Card`, la DataTable, el menú lateral y la barra superior. Lo que se abre encima
  (Sheet, Dialog, menús, tooltips) sigue opaco.
- **Shell flotante en escritorio**: menú lateral `variant="floating"` y barra superior como tarjetas a 12 px de los
  bordes (la barra con blur, porque el contenido pasa por debajo). En el teléfono, la barra de borde a borde y el menú
  como drawer opaco.
- **Estado vacío: `EmptyState`** (`src/components/domain/empty-state.tsx`, adaptado de KokonutUI): tarjetas en abanico
  que se abren al pasar por la acción principal. `size="sm"` dentro de tarjetas y tablas; `tone="success"` para
  "todo en orden". `action.to` navega (botón link), `action.onClick` actúa (botón). La DataTable lo usa sola si `empty`
  es un texto; para una acción ("Limpiar filtros") se le pasa un `<EmptyState>`. No usar `ui/empty` directo.
- **Tooltips de gráficos**: BKlit los monta dentro del contenedor del gráfico y la tarjeta (o el ScrollArea) los
  recortaba; el z-index no alcanza porque recorta el `overflow`. Van a una capa fija en `<body>` que copia el
  rectángulo del gráfico (`src/components/charts/chart-overlay.ts`, usada por `tooltip-box` y `cursor-tooltip-box`).
  En gráficos de categorías con rótulos largos, `showDatePill={false}` (la píldora del eje los corta).
- **Avisos**: `import { toast } from "@/lib/toast"` (misma forma que Sonner: `toast(msg, { description, action })`,
  `toast.success`, `toast.error`…). Los dibuja la pila de KokonutUI (`@kokonutui/notification-stack`, adaptada):
  abajo a la derecha en escritorio, centrados abajo en el teléfono. Sonner ya no está instalado.
- **Estado activo ≠ hover**: lo seleccionado es una pastilla elevada (superficie + borde + sombra) que no cambia con
  el mouse; el hover es un tinte tenue. Así está en el menú (`--sidebar-active`) y en `Toggle`/`ToggleGroup`.
- Totales de todas las tiendas en gráficos: `var(--chart-total)` (neutro). Los `--series-N` son solo de cada vendedor.
- Mezclas de color para rampas: `color-mix(in oklab, …)`; en `oklch` el blanco arrastra el tono (ámbar → rosa).
- BKlit formatea fechas y números en `es-AR` (`src/components/charts/chart-formatters.ts`); sus ejes Y laterales
  cortan nombres largos a 70 px: para tiendas usar `BarList` (nombre arriba, barra a todo el ancho).

## Dirección visual

Neutros fríos (tinte H 260) donde **el color solo significa algo**: estado o acción. La identidad de cada vendedor es su
color de serie (`--series-1..5`) siempre acompañado de sus iniciales. Claro con sombras suaves; oscuro sin sombras,
con superficies escalonadas (`surface-1..3`) y bordes alpha. Fondo de líneas KokonutUI fijo y tenue detrás de todo:
por eso el contenido va en tarjetas flotantes translúcidas (`bg-panel`) y la página no pinta fondo propio.

| Token / clase | Uso |
|---|---|
| `bg-primary` · Button `primary` / `default` | Acción principal de la pantalla (una por bloque) |
| `accept` | Confirmar, enviar (Enviar por WhatsApp, Agregar) |
| `reject` | Rechazar, posponer |
| `delete` | Borrar, dar de baja, ignorar (destructivo) |
| `edit` | Modificar, tomar (“Lo tomo”), info |
| `warning` | Advertencia, desincronizado, demorado |
| `neutral` | Cancelar, cerrar |
| `*-soft` (Button) | Acción secundaria dentro de una tarjeta: texto de color, fondo suave al pasar |
| Badge `success` `warning` `error` `info` `neutral` `outline` | Estados (al día, desincronizado, sin conexión…) |
| `bg-{accept,…}-soft` + `text-{accept,…}-ink` | Fondos suaves con texto legible (chips, avisos) |
| `bg-panel shadow-card ring-1 ring-foreground/10` | Tarjetas, menú lateral y barra superior (40 % de `--card`); `rounded-xl` afuera, `rounded-lg` adentro con `p-1.5` (radio interno = externo − padding) |
| `--series-N` / `sellerColor(seller)` | Color del vendedor (gráficos, avatar, punto). Siempre por `sellerColor`: puede tener uno propio (`seller.color`) |

Botones **por intención, nunca por color**. Nada de hex/rgb/hsl sueltos: todo sale de tokens.
Animaciones solo desde `src/lib/motion.ts` (`pageEnter`, `staggerList` + `listItem`, `iconSwap`, `reveal`, `springs`), solo
transform/opacity/filter, y sin clases `transition-*` en un elemento que anima Motion.

## Piezas compartidas (fundación: solo lectura para los módulos)

| Pieza | Dónde |
|---|---|
| Tokens, tema claro/oscuro | `src/index.css`, `src/components/theme-provider.tsx` |
| Shell: menú lateral (cuenta abajo), barra superior (frescura + herramientas rápidas), barra inferior del teléfono, fondo | `src/components/layout/` |
| Pestañas: `SmoothTab` (indicador deslizante, arrastre táctil entre paneles, alto que sigue al panel). Reemplaza a `ui/tabs` en todas las pantallas | `src/components/kokonutui/smooth-tab.tsx` |
| Menú que crece desde su botón: `ProfileDropdown` + piezas (ítem, separador, elección, mantener para confirmar). Cuenta en el lateral (abre hacia arriba) y herramientas rápidas (tema, copiar enlace, exportar, probar conexiones) | `src/components/kokonutui/profile-dropdown.tsx` |
| Router (rutas con carga diferida; cada una con su esqueleto de carga) | `src/app/router.tsx`, `src/components/domain/skeletons.tsx` |
| Datos y tipos | `src/api/`: se lee con `useData(getX)` y se guarda con `mutate` (refresca solo); acciones en `src/lib/orders.ts` y `src/lib/stock.ts` | `docs/api-contract.md` |
| Popover que crece desde su botón: `MorphPopover` (Base UI Popover + recorte en CSS `.morph-popup`). Observación de pedidos y frescura de datos | `src/components/kokonutui/morph-popover.tsx` |
| Acción crítica con cuenta para deshacer: `UndoButton` (cancelar pedido) | `src/components/kokonutui/undo-button.tsx` |
| Rueda de valores: `WheelPicker` (hora fija de la lectura automática) | `src/components/kokonutui/wheel-picker.tsx` |
| Riel de tarjetas con inercia: `CardRail` (Vendedores, cuando son muchas) | `src/components/kokonutui/carousel-cards.tsx` |
| Indicadores: `StatGrid` + `StatCard` (en el teléfono, una sola tarjeta 2×2) | `src/components/domain/stat-card.tsx` |
| Reglas de negocio | `src/lib/metrics.ts` (`getStats`, `percentChange`, `pendingOrders`, `waitMinutes`, `isOverdue`, `dailySeries`, `openAlerts`, `unresolvedFields`, `severity`…) |
| Formato | `src/lib/format.ts` (`formatCurrency`, `timeAgo`, `formatDuration`, `formatShortDate`, `formatLastRead`, `whatsappUrl`…) |
| Textos compartidos | `src/data/labels.json` (estados, medios de pago, períodos), `src/data/navigation.json` |
| Dominio | `src/components/domain/`: `SellerAvatar`, `SellerDot`, `SellerName`, `sellerColor`, `ConnectionBadge`, `CatalogBadge`, `OrderStatusBadge`, `WaitChip`, `MissingValue`, `StatCard`, `Change`, `PageHeader`, `Section`, `ContentCard`, `CardLink`, `ChartLegend`, `BarList`, `EmptyState` |
| Avisos | `src/lib/toast.ts` + `src/components/layout/notifications.tsx` |
| Aviso de pedido nuevo: `OrderAlerts` consulta `/orders/latest` cada 20 s; timbre con Howler (`assets/bell.mp3`, de Ion.Sound, MIT) y notificación del sistema | `src/components/layout/order-alerts.tsx`, `src/lib/order-alerts.ts`, `public/notificaciones.js` |
| DataTable (orden, búsqueda, filtros, carga por scroll) | `src/components/data-table/` — ver más abajo |
| Texto de un renglón con “…” y tooltip si no entra: `TruncatedText` (con el dedo baja de renglón) | `src/components/domain/truncated-text.tsx` |
| Selector de color: `ColorPicker` (shadcn.io, sobre Ark UI). Dentro de un diálogo va `inline` con el panel en un Popover de Base UI (`seller-color-field.tsx`) | `src/components/ui/color-picker.tsx` |
| Gráficos BKlit | `src/components/charts/` (`bar-chart`, `bar`, `bar-x-axis`, `area-chart`, `area`, `x-axis`, `grid`, `tooltip`, `sparkline`) |
| shadcn | `src/components/ui/` |

### DataTable

```tsx
import { DataTable, type DataTableColumn } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/column-header"

const columns: DataTableColumn<Order>[] = [
  { accessorKey: "number", header: "Pedido" },
  { accessorKey: "total", meta: { className: "text-right" },
    header: ({ column }) => <DataTableColumnHeader column={column} title="Total" numeric />,
    cell: ({ row }) => formatCurrency(row.original.total) },
]
<DataTable label="Pedidos" columns={columns} data={orders} search={{ placeholder: "Buscar cliente o número" }}
  filters={table => <MiSelect onChange={v => table.getColumn("sellerId")?.setFilterValue(v)} />}
  initialSorting={[{ id: "createdAt", desc: true }]} onRowClick={o => abrir(o)} />
```

Las filas entran de a 30 al bajar (`useScrollPages`, que también usan las tarjetas del teléfono). Pasar `data` y `columns` con
`useMemo`: las filas solo se redibujan si cambian. `compact` = entera, sin buscador ni scroll propio (tablas de 4–7 filas). Las columnas son fijas: no hay menú
para ocultarlas. `hidden` es para las que solo sirven para ordenar.

## Módulos

Estado: pendiente · en curso · migrado · verificado

| Módulo | Ruta | Carpeta | Estado | Responsable | Depende de | Notas |
|---|---|---|---|---|---|---|
| Fundación | — | `src/{app,api,lib,components}` | migrado | principal | — | Shell, tokens, datos, DataTable |
| Componentes (referencia) | `/componentes` | `features/components` | migrado | agente | fundación | Solo en la maqueta; sale de producción |
| Hoy | `/hoy` | `features/today` | migrado | principal | fundación | Dashboard: indicadores (contra ayer a esta hora), ventas 14 días, ventas por tienda, espera de los por confirmar, los que más esperan, alertas por vendedor y gravedad, precio y stock. Cada tarjeta lleva a su tabla filtrada |
| Pedidos | `/pedidos` | `features/orders` | migrado | agente | fundación | DataTable con menú “…” + detalle en modal (acciones en su menú “…”); `?pedido=`, `?ver=remito`. Editar es una página: `/pedidos/:id/editar`; `?estado=pending`; teléfono: tarjetas + filtros en Sheet. Columnas reutilizables: `createOrderColumns` |
| Alertas | `/alertas` | `features/alerts` | migrado | agente | fundación | Por vendedor / por producto, ignorar vs posponer, aviso por WhatsApp en cola. URL: `?vendedor=` `?sku=` `?tipo=1\|2\|3` `?estado=ignoradas` `?vista=producto\|vendedor` |
| Catálogo | `/catalogo` | `features/catalog` | migrado | principal | Stock | Artículos en tarjetas con foto, filtro por categoría y `?articulo=`. Las categorías se cargan acá o desde el formulario del artículo, que es el mismo de Stock (`product-form.tsx`). Las fotos se achican en el navegador (`src/lib/photos.ts`) y se suben al guardar |
| Vendedores | `/vendedores` | `features/sellers` | migrado | agente | fundación | Tarjeta por tienda (problemas primero) con sparkline y variación + tabla “El día por tienda” (salió de Hoy). `?periodo=` |
| Ficha de vendedor | `/vendedores/:sellerId/:tab?` | `features/sellers` | migrado | agente | Pedidos | Tabs Resumen / Pedidos / Catálogo / Actividad / Tienda en la URL; la tienda embebida carga solo al tocar “Cargar la vista previa” |
| Reportes | `/reportes` | `features/reports` | migrado | agente | fundación | Resumen (indicadores, ventas por vendedor, heatmap de BKlit, pedidos por día apilados, tabla) y calendario mes/semana/día. URL: `?vista=calendario` `?periodo=` `?medida=pedidos` `?cal=semana\|dia` `?fecha=AAAA-MM-DD`. El heatmap está instalado a mano en `src/components/charts/heatmap/`: **no correr** `shadcn add @bklit/heatmap-chart` (pisa `tooltip-box` y `chart-context`) |
| Configuración | `/configuracion` | `features/settings` | migrado | agente | fundación | Tabs `?seccion=usuarios\|tiendas\|vendedores\|cuenta`. Usuarios solo para administradores; tiendas y vendedores, los demás solo los ven. Se borran solo si nunca se usaron (`FormDialog remove`); desactivar un vendedor cancela sus pedidos sin despachar; los avisos de pedidos se configuran en Mi cuenta. Alertas, avisos y actividad vuelven con Pedix (están en el historial de git) |
| Exportar | (diálogo) | `features/reports` | migrado | agente | Reportes | 6 reportes en Excel (.xlsx), PDF o CSV (`;` + BOM, decimales con coma, escape de fórmulas). Verificado descargando los archivos |
| Ingreso | `/ingresar` | `features/sign-in` | migrado | principal | fundación | Fuera del shell. Ingreso y registro (queda pendiente hasta que un administrador lo aprueba). Sin sesión, el router manda a `/ingresar?volver=<ruta>` y vuelve ahí al ingresar |
| PWA | — | config | migrado | principal | todo | Manifest y service worker en `vite.config.ts`; avisa cuando hay versión nueva |

### Reglas para los agentes de módulo

- Cada agente escribe **solo** en `src/features/<module>/`. Sus textos van en `src/features/<module>/copy.json`
  (no en `src/data/`, que guarda los datos que mañana vienen de la API).
- Todo lo demás es de solo lectura. Si hace falta un cambio en la fundación o un componente que sirva a varios
  módulos, no se crea ni se edita: se devuelve como **pedido a la fundación** en el informe final.
- La página es el `default export` de `src/features/<module>/page.tsx` (la ruta ya existe).
- Entre módulos se navega por URL, no importando pantallas: p. ej. abrir un pedido es `/pedidos?pedido=%230384`.
- No se instalan componentes (shadcn, KokonutUI, BKlit) ni se corre `shadcn add`: si falta uno, va como pedido a la
  fundación, que lo consulta antes de elegirlo.
- Tarjetas: siempre `ContentCard`; vacíos: siempre `EmptyState`; tablas: siempre `DataTable` (ver Convenciones).
- Terminado = todas las funciones y bloques del mockup de esa pantalla (o la diferencia anotada), dirección visual de
  arriba, claro y oscuro, teléfono (390 px) y escritorio, `typecheck` y `lint` sin errores, y capturas sin
  avisos de desborde ni errores de consola.

## Pedidos a la fundación

| Pedido | Origen | Estado |
|---|---|---|
| `--neutral-soft` / `--neutral-ink` | Componentes | hecho |
| `Alert` variante `warning` | Componentes | hecho |
| Botón de cerrar de `Sheet`/`Dialog` decía “Close” | Pedidos | hecho (“Cerrar”) |
| `WaitChip` en sans `tabular-nums`, no mono | revisión | hecho |
| `DataTable`: orden controlado (`sorting` / `onSortingChange`) y volver a la página 1 desde afuera | Pedidos | pendiente (hoy lee `table.state.sorting` dentro de `filters`) |
| Período compartido entre módulos (Reportes, Vendedores, Pedidos) en la URL | Pedidos / critica.md | hecho (convención): cada pantalla lee `?periodo=today\|d7\|d30` (por defecto `d7`, Pedidos `today`) y los enlaces entre pantallas lo pasan. Sin estado global |
| Barrel `src/components/domain/index.ts` | Hoy | descartado: importar de cada archivo mantiene el code splitting claro |
| `ContentCard` plegable (el título pliega el cuerpo) | Alertas | pendiente |
| `ToggleGroup` de un valor que no se pueda desmarcar | Alertas | pendiente |
| Selector de fecha / rango (hoy `<input type="date">`) y `RadioGroup` (hoy radios nativos) | Reportes | pendiente: consultar componentes |
| Título propio en el tooltip de gráficos de barras (hoy sale el rótulo del eje) | Reportes | pendiente |
| Diálogo de Exportar compartido (la ficha hoy solo avisa con un toast) | Vendedores | pendiente: subir `features/reports/export-dialog.tsx` a la fundación |
| `OrderCards` con opción de ocultar el vendedor; tabla que pase a tarjetas en el teléfono | Vendedores | pendiente |
| Pie de `Dialog` fijo abajo (en el teléfono “Descargar” quedaba fuera de vista) | revisión | hecho |
| El alta de vendedor no pide nombre de contacto (`contactName` queda vacío y los avisos dirían "Hola, ."): decidir si se pide | Configuración | pendiente: decidir con el usuario |
| `Settings.ignoreExpiry` y `Seller.logo` en el contrato de la API | Configuración | pendiente (`docs/api-contract.md`) |
| Ancho propio para controles en `Field orientation="responsive"` (hoy `w-28!`) | Configuración | pendiente |
| Tabs que desbordan en el teléfono: desvanecer el borde para que se note que hay más | revisión | hecho (SmoothTab) |
| Ruta real del pedido en el admin de Pedix (`${adminUrl}/pedidos/<n>`, se guarda en `externalUrl` al importar) | Pedidos | pendiente de confirmar con Pedix |
| Cancelar un pedido desde el gestor (hoy simulado con `UndoButton`): confirmar que la API de Pedix lo permita; borrar pedidos no existe en Pedix | Pedidos | pendiente de confirmar con Pedix |
| Observaciones de pedidos: tabla propia en el backend (`notes`, ver contrato) | Pedidos | pendiente (backend) |
| Detalle del pedido en modal centrado (en el teléfono sube desde abajo) con Editar (todos los campos) y Remito (imprimir o PDF); lo editado y los remitos se simulan en `src/lib/order-edits.ts` | Pedidos | hecho; con backend: `PATCH /orders/:number` y `POST /orders/:number/remito` |
| Diálogos y hojas con el estilo de las tarjetas (panel translúcido con desenfoque) | revisión | hecho |
| Lectura automática (cada N min / hora fija) es preferencia del navegador; con backend, decidir si la lectura la dispara el servidor | Shell | pendiente |

## Diferencias intencionales con el mockup

- La entrada es **Hoy** (triage), no Reportes (critica.md §1.1).
- Torta de Reportes eliminada; barras con el color de cada vendedor (critica.md, Reportes).
- La tienda embebida (iframe) pasa a ser un tab opcional de la ficha (critica.md, Vendedores).
- Hoy pasó de colas + tabla a **dashboard con gráficos**; la tabla “El día por tienda” sale de Hoy y su detalle
  (pedidos, por confirmar, espera más larga y última lectura por tienda) va a la tabla de **Vendedores**.
  Mientras tanto lo muestra el tooltip de “Ventas de hoy por tienda”.
- Pedidos acepta `?periodo=today|d7|d30`, `?vendedor=<id>`, `?estado=pending`, `?orden=espera` y `?pedido=%23NNNN`.
  Alertas deberá aceptar `?sku=` y `?vendedor=` (los usa Hoy).
