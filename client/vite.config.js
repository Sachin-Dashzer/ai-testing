import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API runs on :8080 (server) and Vite on :5173.
export default defineConfig({
  plugins: [react()],
  // Every build stamps its own id onto the legacy Desk file URLs. Those three files keep the same
  // names on every deploy, so without this a cached copy cannot be told apart from a newer one -
  // which is how a phone can sit on an old UI after a deploy has gone out.
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:8080", changeOrigin: true },
      "/whatsapp": "http://localhost:8080",
      "/mcp": "http://localhost:8080",
    },
  },
});
