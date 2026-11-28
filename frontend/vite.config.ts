import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
export default defineConfig(async () => ({
  plugins: [react()],

  server: {
    port: 1430,
    strictPort: true,
  },
  resolve: {
    alias: {
      "@": "/src",
    },
  },
}));
