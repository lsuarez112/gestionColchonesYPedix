# Core: revisión crítica de mockups de panel admin y plan de implementación

Documento portable para usar en otro repo con otras capturas. Resume el método, los criterios y las decisiones de diseño que salieron de la revisión del "Gestor de vendedores" (panel que centraliza varias tiendas/portales de terceros). Lo específico de ese proyecto está marcado como *ejemplo*.

## 0. Prompt de arranque (pegar en el repo nuevo)

> Te paso capturas de un mockup (HTML/CSS/JS vanilla) de un panel admin. Sé crítico. Seguí el método de `core-revision-mockups-admin.md`: primero entendé qué es el producto y quién lo usa, después revisá cada captura con el checklist, y devolveme recomendaciones priorizadas. Después vamos a migrar a React + TypeScript + shadcn + Motion.

## 1. Método (en este orden)

1. **Ver todas las capturas antes de opinar.** Escritorio claro, oscuro, móvil, modales y página de componentes. Los problemas más graves suelen estar en lo que se repite entre pantallas.
2. **Definir el producto en una frase.** ¿Qué se decide acá y quién lo hace? ¿Es de lectura, de acción o de ambas? ¿Cuántos usuarios (en el ejemplo, 2–3)? Todo el resto se critica contra esto.
3. **Verificar consistencia de datos.** Sumar totales, cruzar contadores del menú con las listas, comparar períodos. Un mockup con datos que no cierran pierde credibilidad con el cliente.
4. **Revisar cada pantalla con el checklist (sección 2).**
5. **Priorizar:** primero decisiones de producto, después pantallas, al final estilo.
6. **Entregar** en este formato: lo que ya está bien (breve), decisiones de producto, crítica por pantalla, mapeo de migración, orden de iteración.

## 2. Checklist de criterios (aplicable a cualquier panel admin)

### Producto y flujo
- ¿Hay una pantalla de "qué hago ahora" (triage), o la entrada es solo análisis?
- Si el sistema es de solo lectura sobre otro (API de terceros), ¿cada acción lleva por deep link al lugar exacto del sistema externo?
- ¿Los flujos de aviso/notificación están cerrados de punta a punta (enviado, pendiente, resuelto, reabierto)?
- ¿Hay responsabilidad entre usuarios: asignación ("lo tomo"), auditoría de quién hizo qué, roles?
- ¿Hay avisos fuera de la app (WhatsApp, mail, push) para lo que no puede esperar?

### Confianza en los datos
- ¿Se ve cuándo se leyó cada fuente por última vez? ¿Hay indicador global?
- Si una fuente está caída, ¿se muestra "—" y "sin datos desde…" en lugar de un 0 falso? ¿Se marca en los totales?
- ¿Los porcentajes sobre muestras chicas muestran la cantidad real ("1 de 8")?
- ¿Los períodos por defecto son consistentes entre pantallas (o hay un selector global)?
- ¿Los KPI mezclan alcances (tarjetas de "hoy" con filtro de "7 días")?

### Listas y alertas
- ¿Hay jerarquía, o son N tarjetas idénticas con N botones primarios? Agrupar, ordenar por severidad, colapsar.
- Ruido repetido (el mismo aviso en cada fila) → un solo banner por grupo.
- ¿Se puede ver "por entidad" y "por producto/causa"? Muchos problemas son una causa raíz con N síntomas.
- Acciones ambiguas ("Dejar pasar"): separar ignorar de posponer, con deshacer y registro de quién.
- ¿Se muestra la antigüedad (tiempo de espera) de lo pendiente? Es casi siempre el dato más valioso.
- Diff de texto largo: inline, no dos bloques.

### Tablas, detalle y formularios
- Detalle en Sheet lateral (conserva contexto, permite anterior/siguiente) antes que modal; fila entera clickeable.
- Texto truncado → tooltip. Columnas configurables. Orden y paginación.
- Cambios que afectan qué se muestra o se alerta: toast con deshacer.
- Alta/baja de entidades, credenciales con "probar conexión", usuarios y roles: ¿están contemplados?
- Un solo botón primario por vista y que sea la acción más frecuente.

### Gráficos
- Usar el color de la entidad (no negro/gris) para mantener identidad.
- No duplicar la misma serie en dos marcas (barras + línea). Apilar por entidad si agrega información.
- KPI donde bajar es bueno: definir la semántica verde/rojo explícitamente.
- Evitar gráficos de torta con pocas porciones.

### Formato y copy (es-AR)
- Una sola regla de importes: completo en KPIs y tablas, compacto solo en gráficos. `Intl.NumberFormat('es-AR')` con `notation: 'compact'`.
- Números en sans con `tabular-nums`, no en mono (mono solo para códigos/SKU).
- Nombres consistentes para la misma acción (no "Exportar" y "Descargar CSV" a la vez).
- **CSV para Excel es-AR:** separador `;`, coma decimal y BOM UTF-8; o directamente `.xlsx`.

### Modo oscuro y accesibilidad
- Contraste de barras y bordes en oscuro; elevación de cards (no solo borde).
- Toggle de tema con 3 estados (sistema / claro / oscuro) y etiqueta.
- Contraste de chips de color con texto chico (WCAG 4.5:1). No depender solo del color: iniciales/íconos además.
- No repetir color entre entidades (deshabilitar los ya usados en el selector).

### Móvil
- Filtros en un sheet detrás de un botón "Filtros", no apilados antes del primer resultado.
- Tarjeta entera tocable (target ≥ 44 px), sin controles que solo tienen sentido en escritorio ("Columnas").
- Bottom nav con 4 destinos principales y badges; el resto en "Más". Páginas internas de referencia (p. ej. "Componentes") fuera de la navegación de producción.
- Gráficos de barras: nombre arriba y barra a ancho completo; cuidar el radio mínimo (barras chicas se ven recortadas).
- "Cargar más" en lugar de paginación numerada.
- Evitar iframes con scroll propio dentro de la página.

### Embeds de terceros
- Verificar `X-Frame-Options` / `frame-ancestors` antes de diseñar alrededor de un iframe. Un iframe grande y mayormente vacío no justifica el espacio: mejor tabs (Resumen / Pedidos / Catálogo / Actividad) y el embed como tab lazy.

## 3. Patrones de diseño que conviene fijar desde el principio

- **Home "Hoy"** con tres colas: pendientes con antigüedad, fuentes caídas o sin datos, discrepancias.
- **Estados de frescura** como componente de sistema: fuente al día, desactualizada, sin conexión, con "última lectura hace X".
- **Alertas agrupadas** por entidad, con severidad y toggle "por entidad / por producto".
- **Ficha de entidad con tabs** y contacto directo (WhatsApp) + última lectura.
- **Filtros en la URL** para que las vistas sean compartibles entre usuarios.
- **Exportación unificada** con un único punto de entrada y resumen previo ("N renglones · fechas").

## 4. Stack de migración (React + TypeScript + shadcn + Motion)

| Mockup | Implementación |
|---|---|
| Sidebar, menú | shadcn `Sidebar`; en móvil, bottom nav propio |
| Tabs de vista, selectores de período, Barras/Torta | `Tabs`, `ToggleGroup` |
| Tablas | `Table` + TanStack Table (visibilidad de columnas, orden, paginación) |
| Detalle de fila | `Sheet` |
| Diálogos (exportar, confirmaciones) | `Dialog` |
| Gráficos | shadcn `Chart` (Recharts), `--chart-1..n` = color de cada entidad |
| Avisos | Sonner (con acción "Deshacer") |
| Búsqueda global | `Command` (⌘K) |
| Estado en URL | nuqs (período, entidad, estado) |
| Datos | TanStack Query con refetch/polling; el estado *stale* alimenta el indicador de frescura |
| Formato | `Intl.NumberFormat('es-AR')`, `date-fns` con locale es-AR |

**Tokens:** pasar la paleta del mockup a variables CSS del tema de shadcn (OKLCH). Mantener color solo para significado (estado) y para identidad de entidad.

**Motion (motion.dev), solo con función concreta:**
- `layoutId` en el indicador de tabs.
- `AnimatePresence` + `layout` al resolver una alerta (la tarjeta colapsa y la lista se reacomoda).
- Entrada lateral del Sheet.
- Barras que crecen al cargar; skeleton hasta que llegan los datos.
- 150–250 ms. Sin count-up en cada refetch. Respetar `prefers-reduced-motion`.

## 5. Orden sugerido de iteración

1. Frescura de datos y estados offline/stale (guion en vez de 0, "Última lectura").
2. Rediseño de la pantalla de alertas/pendientes (agrupar, severidad, vista por causa, ignorar vs posponer).
3. Home "Hoy" y tiempo de espera en los pendientes.
4. Ficha de entidad con tabs, sin iframe como pieza central.
5. Móvil: bottom nav, filtros en sheet, tarjetas tocables.
6. Exportación: `;` + BOM o `.xlsx`, un único punto de entrada.
7. Roles, auditoría y avisos externos.

## 6. Ejemplo resumido (proyecto original)

- **Producto:** panel de 2–3 personas que centraliza pedidos, ventas y catálogos de 4 tiendas de vendedores sobre un portal de terceros de solo lectura. Las acciones se hacen en el admin de cada vendedor.
- **Hallazgos más graves:** vendedor sin conexión mostrando "0" como si fuera real; pantalla de alertas con 9 tarjetas idénticas y 9 botones primarios; falta de tiempo de espera en pedidos por confirmar; iframe de tienda ocupando ~650 px con la mitad en blanco; CSV que se abriría en una sola columna en Excel es-AR.
