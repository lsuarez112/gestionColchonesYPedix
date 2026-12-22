import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { VitePWA } from "vite-plugin-pwa"

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // "prompt": una versión nueva avisa y espera; recargar sola cortaría un conteo a la mitad.
      registerType: "prompt",
      manifest: {
        name: "Gestor de pedidos",
        short_name: "Pedidos",
        description: "Pedidos y stock de las tiendas",
        lang: "es-AR",
        start_url: "/hoy",
        display: "standalone",
        background_color: "#0f1013",
        theme_color: "#0f1013",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        shortcuts: [
          { name: "Escanear", url: "/escanear" },
          { name: "Pedidos", url: "/pedidos" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,woff2,wasm}"],
        // Partes opcionales de jsPDF (HTML y SVG a PDF) que los reportes no usan.
        globIgnores: ["**/html2canvas-*.js", "**/purify.es-*.js", "**/index.es-*.js"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        importScripts: ["/notificaciones.js"],
        navigateFallbackDenylist: [/^\/(api|webhooks|health)/],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  server: { proxy: { "/api": process.env.API_URL ?? "http://127.0.0.1:3000" } },
})
