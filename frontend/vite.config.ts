import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
export default defineConfig(async () => ({
  plugins: [react()],

  server: {
    port: 1430,
    strictPort: true,
    // HMR で開発するとき: wrangler dev --local --port 8787 を別に起動し、API をそこへ流す
    proxy: {
      "/api": "http://localhost:8787",
      "/health": "http://localhost:8787",
    },
  },
  resolve: {
    alias: {
      "@": "/src",
    },
  },
}));
