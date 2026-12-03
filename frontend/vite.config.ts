import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Tarikh0 — Odisha District Court Sidecar",
        short_name: "Tarikh0",
        description: "Offline-first Legal Aid Triage & Dynamic Wave Scheduling Sidecar",
        theme_color: "#0f172a",
        background_color: "#f8fafc",
        display: "standalone"
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg}"]
      }
    })
  ],
  server: {
    port: 5173
  }
});
