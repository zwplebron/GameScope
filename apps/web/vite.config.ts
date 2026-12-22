import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [tailwind()],
  optimizeDeps: { include: ["react/jsx-dev-runtime"] },
  server: { proxy: { "/api": "http://127.0.0.1:3000" } },
});
