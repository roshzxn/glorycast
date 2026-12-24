import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:50010",
      "/media": "http://127.0.0.1:50010",
      "/uploads": "http://127.0.0.1:50010",
      "/fonts": "http://127.0.0.1:50010",
      "/fonts.css": "http://127.0.0.1:50010",
      "/ws": {
        target: "ws://127.0.0.1:50010",
        ws: true
      }
    }
  }
});
