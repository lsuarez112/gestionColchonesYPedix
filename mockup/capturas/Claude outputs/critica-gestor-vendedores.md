# Gestor de vendedores — crítica del mockup y plan de iteración

Revisión de las 16 capturas (`01-reportes` a `16-movil-menu`): escritorio claro, oscuro, móvil, ficha de vendedor, configuración, exportar y página de componentes.

## Lo que ya está bien

- Paleta neutra donde el color solo significa estado (ámbar = desincronizado, rojo = sin conexión, verde = al día).
- Datos internamente consistentes: las sumas por vendedor cierran con los totales de ventas, pedidos, alertas y "por confirmar".
- Textos honestos sobre la limitación de Pedix ("solo permite leer los catálogos").
- Diálogo de exportación claro, con resumen previo ("4 renglones · 100 pedidos · fechas").
- Modo oscuro y versión móvil ya contemplados, y una página de Componentes que sirve de base para el design system.

---

## 1. Decisiones de producto (lo más importante)

1. **Falta una pantalla de "qué hago ahora".**
   La entrada es Reportes, que es análisis. Para 2–3 personas que operan, el trabajo diario es triage: pedidos por confirmar con su tiempo de espera, vendedores sin conexión y precios desalineados.
   → Home **"Hoy"** con esas tres colas. Reportes pasa a segundo plano.

2. **Datos viejos que se ven como actuales.**
   Casa Villa María figura "Sin conexión", pero en Vendedores y en su ficha muestra "Pedidos hoy 0" y "Por confirmar 0". También entra en los totales de Reportes sin ninguna marca. Un 0 falso es peor que un guion.
   → Mostrar "—" y "sin datos desde ayer 18:40".
   → Indicador global **"Última lectura hace X"** en el header. Hoy solo existe en Alertas y Pedidos no dice cuándo se actualizó.

3. **Todo el flujo termina en un link externo.**
   Como Pedix es de solo lectura, el valor de la herramienta es llevarte al lugar exacto.
   → Verificar que "Corregir en Pedix" y "Abrir en Pedix" sean deep links al producto o pedido, no al home del admin.

4. **"Avisar al vendedor" está sin definir.**
   No se sabe por qué canal sale ni con qué mensaje. En Componentes existe el estado "Vendedor avisado · 16:26" pero no aparece en ninguna pantalla.
   → Cerrar el ciclo: avisado → resuelto automáticamente al releer → reabierto si reaparece.

5. **Faltan mecanismos para trabajar de a varios.**
   → Auditoría: quién dejó pasar qué y cuándo.
   → "Lo tomo" en alertas y pedidos, para que dos personas no pisen lo mismo.

6. **Avisos fuera de la app** (WhatsApp, mail o push) para pedidos por confirmar pasado un tiempo y para vendedor offline. Conviene que entre en v1.

---

## 2. Crítica por pantalla

### Reportes

- Las barras de "Ventas por vendedor" son negras: se pierde la identidad de color del vendedor justo donde más sirve. → Usar el color del vendedor.
- En "Pedidos por día", barras y línea muestran la misma serie. → Elegir una, o apilar por vendedor (ahí sí agrega información).
- El KPI "Cancelados" rompe el patrón de los otros tres: sin flecha ni color, y como bajar es bueno, la semántica verde/rojo se invierte. → Definirla explícitamente.
- Porcentajes sobre muestras chicas engañan: el 12,5 % de cancelados de Villa María es 1 pedido de 8. → Mostrar "1 de 8".
- Tres formatos de importe: `$ 43.950.900`, `$ 20,5 M` y `$ 441 mil`. → Una sola regla (completo en KPIs y tablas, compacto solo en gráficos) y sans con `tabular-nums` en lugar de mono.
- "Torta" con 4 porciones aporta poco. → Sacarla.

### Alertas (la pantalla más débil)

- 9 tarjetas idénticas con 9 botones negros, sin jerarquía. En móvil son unas 4 pantallas de scroll.
  → Agrupar por vendedor, colapsable.
  → Ordenar por severidad: precio y stock > nombre y categoría > imagen y descripción.
- Villa María repite 5 veces "Sin conexión…". → Un solo banner por grupo y marcar esas alertas como "posiblemente desactualizadas".
- Colchón COL-140, Almohada y Sommier aparecen desalineados en dos vendedores. Probablemente cambió la master y no se propagó: es un problema, no cuatro. → Toggle "por vendedor / por producto".
- En descripciones largas, mostrar el diff palabra por palabra en vez de dos bloques.
- "Dejar pasar" es ambiguo. → Separar "Ignorar hasta que cambie el valor" de "Posponer 7 días", con deshacer.
- Faltan la antigüedad de cada alerta ("hace 3 días") y un filtro por tipo de campo.

### Pedidos

- Las tarjetas dicen "hoy" pero el filtro dice "7 días": se mezclan los alcances.
- Falta el **tiempo de espera** de los "Por confirmar". El export ya lo calcula y la UI no, y es el dato más valioso de la pantalla. → Resaltar los que pasan un umbral y permitir ordenar por antigüedad.
- Detalle: usar **Sheet lateral** en vez de modal, con la fila entera clickeable (hoy solo el ícono).
- Al detalle le faltan teléfono del cliente, dirección de envío y medio de pago, y un "Avisar al vendedor".
- Los nombres de producto truncados no tienen tooltip.

### Vendedores y ficha

- Un vendedor sin conexión debería pesar más visualmente. → Problemas primero, o borde de color.
- "▲ 4 % · 41,8 % del total" junta dos métricas en una línea. → Separarlas y sumar un sparkline.
- Períodos inconsistentes: Reportes usa 7 días y Vendedores 30. → Selector global de período.
- **El iframe de la tienda** ocupa unos 650 px (unos 300 en blanco) y empuja "Últimos pedidos" bajo el pliegue.
  → Verificar que Pedix permita embeberlo (`X-Frame-Options` / `frame-ancestors`); si no, queda roto.
  → Reemplazar por tabs: **Resumen / Pedidos / Catálogo** (estado de sync por producto) **/ Actividad**. La vista de tienda pasa a ser un tab opcional.
- Faltan el contacto del vendedor (WhatsApp) y la última lectura.
- Hay tres botones en el header con "Abrir tienda" como primario. El primario debería ser la acción más frecuente, probablemente "Abrir admin".
- Breadcrumb y "← Vendedores" son redundantes.

### Configuración

- Solo se vio la pestaña Vendedores, más las reglas en Componentes. "Qué se compara" y "Reglas" parecen lo mismo. → Unificar.
- Faltan alta y baja de vendedor, credenciales con "probar conexión", usuarios con roles y auditoría.
- Impedir repetir color entre vendedores (deshabilitar los ya usados). No depender solo del color: mantener las iniciales también en gráficos.
- Los cambios se aplican "al instante". Para reglas que cambian qué alertas aparecen, agregar un toast con deshacer.

### Exportar

- Cuatro puntos de entrada con nombres distintos ("Exportar" y "Descargar CSV"). → Unificar.
- **Argentina:** un CSV con comas suele abrirse en una sola columna en Excel con configuración regional es-AR, que espera `;` y coma decimal. Sin BOM UTF-8 se rompen tildes y ñ. → Generar con `;` y BOM, o directamente `.xlsx`.

### Modo oscuro

- Las barras gris oscuro sobre negro casi no contrastan, y las cards se distinguen solo por el borde.
- El toggle es un ícono sin etiqueta. → Hacerlo **sistema / claro / oscuro**.

### Móvil

- **Reportes:** la barra de Villa María se ve como un semicírculo recortado y los nombres ocupan el 60 % del ancho. → Nombre arriba, barra a ancho completo.
- **Pedidos:** cuatro controles de filtro antes del primer pedido.
  → Un botón "Filtros" que abra un sheet.
  → Quitar "Columnas", que no tiene sentido en tarjetas.
  → Hacer tocable la tarjeta entera (hoy el único target visible es un ícono chico).
  → Cambiar la paginación por "Cargar más".
- **Navegación:** bottom nav con Reportes, Alertas, Pedidos y Vendedores (con badges) y el resto en "Más". "Componentes" tiene que salir de la navegación en producción.
- **Accesibilidad:** medir el contraste de los chips ámbar con texto mono de 12 px contra WCAG 4.5:1.

---

## 3. Migración a shadcn, React y Motion

### Mapeo de componentes

| Mockup | shadcn / librería |
|---|---|
| Sidebar y menú móvil | `Sidebar` (en móvil, bottom nav propio) |
| Resumen / Calendario, Ventas / Pedidos | `Tabs` |
| Hoy / 7 días / 30 días, Barras / Torta, Escritorio / Móvil | `ToggleGroup` |
| Tablas | `Table` + TanStack Table (el botón "Columnas" = column visibility, orden, paginación) |
| Detalle de pedido | `Sheet` |
| Exportar | `Dialog` |
| Gráficos | `Chart` (Recharts), con `--chart-1..4` = colores de vendedor |
| Avisos | Sonner |
| Búsqueda global de pedidos y productos | `Command` (⌘K) |

### Estado y datos

- Período, vendedor y estado en la **URL** (nuqs): las vistas se pueden compartir entre los tres usuarios.
- TanStack Query con refetch o polling. El estado *stale* alimenta el indicador de frescura y el "sin datos desde…".
- `Intl.NumberFormat('es-AR')` con `notation: 'compact'` reemplaza los tres formatos de importe hechos a mano.

### Motion con función concreta

- `layoutId` en el indicador de tabs.
- `AnimatePresence` + `layout` al resolver una alerta: la tarjeta colapsa y la lista se reacomoda.
- Sheet que entra desde el costado.
- Barras que crecen al cargar y skeleton hasta que llegan los datos.
- Duraciones de 150–250 ms, sin count-up en cada refetch, respetando `prefers-reduced-motion`.

---

## 4. Orden sugerido para iterar

1. Estados offline/stale y frescura de datos (guion en lugar de 0, "Última lectura").
2. Rediseño de Alertas: agrupar, severidad, vista por producto, "Ignorar" vs "Posponer".
3. Home "Hoy" y tiempo de espera en Pedidos.
4. Ficha de vendedor con tabs y sin iframe como pieza central.
5. Móvil: bottom nav, filtros en sheet, tarjetas tocables.
6. Exportación: `;` + BOM o `.xlsx`, y unificar los puntos de entrada.
7. Roles, auditoría y avisos externos (WhatsApp/mail).
