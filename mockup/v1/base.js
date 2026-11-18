// Compartido por index.html y componentes.html: tema claro/oscuro y sidebar colapsable.
// Se carga en el <head>, después del <meta name="color-scheme">, para aplicar lo guardado antes de pintar.
(() => {
  const raiz = document.documentElement;
  const leer = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const guardar = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };

  // Tema: sin nada guardado la página sigue al sistema (lo resuelve el CSS, sin JavaScript).
  // Solo se guarda "light" o "dark" cuando el usuario elige lo contrario de su sistema.
  const sistemaOscuro = matchMedia("(prefers-color-scheme: dark)");
  let tema = leer("tema");
  function aplicarTema() {
    if (tema === "light" || tema === "dark") raiz.dataset.theme = tema; else delete raiz.dataset.theme;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.content = raiz.dataset.theme || "light dark";
  }
  function alternarTema() {
    const sistema = sistemaOscuro.matches ? "dark" : "light";
    const destino = (raiz.dataset.theme || sistema) === "dark" ? "light" : "dark";   // lo contrario de lo que se ve
    tema = destino === sistema ? null : destino;                                      // volver al del sistema = dejar de fijarlo
    guardar("tema", tema);
    aplicarTema();
  }
  aplicarTema();

  // En pantallas angostas el menú es un popover que se abre desde la barra (mismo ancho que el CSS: 51.25em).
  // Sin soporte de popover no se marca nada y el menú queda en línea, como respaldo.
  const angosta = matchMedia("(max-width: 51.25em)");
  const hayPopover = Object.hasOwn(HTMLElement.prototype, "popover");
  if (hayPopover) raiz.dataset.menu = "popover";   // desde el <head>: evita que el menú se vea en línea antes de adaptarlo
  const menuMovil = () => hayPopover && angosta.matches;
  function adaptarMenu() {
    const s = document.getElementById("sidebar"), b = document.getElementById("alternar-sidebar");
    // popovertarget hace que el propio botón abra y cierre el menú; con setAttribute, no con la propiedad
    if (menuMovil()) { s.setAttribute("popover", "auto"); b.setAttribute("popovertarget", "sidebar"); }
    else { s.removeAttribute("popover"); b.removeAttribute("popovertarget"); }
    reflejar();
  }

  raiz.dataset.sidebar = leer("sidebar") || "abierto";
  function alternarSidebar() {
    if (menuMovil()) return;                        // en angosto lo maneja popovertarget
    raiz.dataset.sidebar = raiz.dataset.sidebar === "colapsado" ? "abierto" : "colapsado";
    guardar("sidebar", raiz.dataset.sidebar);
    reflejar();
  }
  function reflejar() {
    const b = document.getElementById("alternar-sidebar"), s = document.getElementById("sidebar");
    if (menuMovil()) {
      const abierto = s.matches(":popover-open");
      b.setAttribute("aria-expanded", abierto);
      b.title = (abierto ? "Cerrar" : "Abrir") + " el menú";
      s.querySelectorAll(".grupo a").forEach(a => a.removeAttribute("title"));
      return;
    }
    const colapsado = raiz.dataset.sidebar === "colapsado";
    b.setAttribute("aria-expanded", !colapsado);
    b.title = (colapsado ? "Mostrar" : "Ocultar") + " el menú (Ctrl + B)";
    // Colapsado solo quedan los iconos: el nombre de cada página pasa a ser su texto de ayuda
    document.querySelectorAll(".sidebar .grupo a").forEach(a => colapsado ? a.title = a.firstElementChild.nextSibling.textContent.trim() : a.removeAttribute("title"));
  }

  // Tablas apilables: cada celda guarda el título de su columna, que el CSS muestra cuando la tabla se apila.
  function etiquetarTablas() {
    document.querySelectorAll("table.apilable").forEach(tabla => {
      const titulos = [...tabla.querySelectorAll("thead th")].map(th => th.textContent.trim());
      tabla.querySelectorAll("tbody tr").forEach(tr => [...tr.children].forEach((td, k) => td.dataset.th = titulos[k] || ""));
    });
  }

  // Tabs que se desplazan: el CSS difumina el borde que tiene más opciones con una animación ligada al scroll.
  // Donde eso no existe, se observa la primera y la última tab y se marca el borde con una clase.
  function insinuarScroll() {
    if (CSS.supports("animation-timeline", "scroll()")) return;
    document.querySelectorAll(".tabs:not([data-observada])").forEach(fila => {
      const primera = fila.firstElementChild, ultima = fila.lastElementChild;
      if (!primera) return;
      fila.dataset.observada = "";
      const o = new IntersectionObserver(cambios => cambios.forEach(c =>
        fila.classList.toggle(c.target === primera ? "mas-inicio" : "mas-fin", c.intersectionRatio < 1)), { root: fila, threshold: 1, rootMargin: "1px" });
      o.observe(primera);
      if (ultima !== primera) o.observe(ultima);
    });
  }

  // Si el tema se cambia en otra pestaña, esta lo sigue.
  addEventListener("storage", e => { if (e.key === "tema") { tema = e.newValue; aplicarTema(); } });

  addEventListener("DOMContentLoaded", () => {
    document.getElementById("tema").addEventListener("click", alternarTema);
    document.getElementById("alternar-sidebar").addEventListener("click", alternarSidebar);
    addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") { e.preventDefault(); alternarSidebar(); } });
    const menu = document.getElementById("sidebar");
    menu.addEventListener("toggle", reflejar);
    // Los enlaces del menú navegan dentro de la misma página: hay que cerrarlo a mano al elegir uno
    menu.addEventListener("click", e => { if (e.target.closest("a") && menu.hasAttribute("popover")) menu.hidePopover(); });
    angosta.addEventListener("change", adaptarMenu);
    adaptarMenu();
    etiquetarTablas(); insinuarScroll();
    new MutationObserver(() => { etiquetarTablas(); insinuarScroll(); }).observe(document.body, { childList: true, subtree: true });   // la app repinta las tablas
  });
})();
