import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// / は静的な LP（index.html）、アプリは app.html。本番は public/_redirects が
// /login、/auth/callback、/app/* に app.html を返す。vite の開発サーバーでも同じ振り分けにする
const pages: Plugin = {
  name: "pages",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const path = req.url?.split("?")[0] ?? "";
      const query = req.url?.slice(path.length) ?? "";
      if (path === "/app" || path.startsWith("/app/") || path === "/login" || path === "/auth/callback") {
        req.url = `/app.html${query}`;
      } else if (path === "/terms" || path === "/privacy" || path === "/contact") {
        req.url = `${path}.html${query}`;
      }
      next();
    });
  },
};

// https://vitejs.dev/config/
export default defineConfig(async () => ({
  plugins: [react(), pages],

  server: {
    port: 1430,
    strictPort: true,
    // HMR で開発するとき: wrangler dev --local --port 8787 を別に起動し、API をそこへ流す
    proxy: {
      "/api": "http://localhost:8787",
      "/health": "http://localhost:8787",
    },
  },
  build: {
    rollupOptions: {
      input: {
        index: "index.html",
        app: "app.html",
        terms: "terms.html",
        privacy: "privacy.html",
        contact: "contact.html",
      },
    },
  },
  resolve: {
    alias: {
      "@": "/src",
    },
  },
}));
