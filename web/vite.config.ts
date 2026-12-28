import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

const backend = "http://127.0.0.1:1069"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
      "@docs": resolve(import.meta.dirname, "../docs"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // 站点的 CSP 不允许 data: 字体
    assetsInlineLimit: 0,
  },
  server: {
    fs: { allow: [".."] },
    proxy: { "/api": backend },
  },
  test: { environment: "jsdom", css: true },
})
