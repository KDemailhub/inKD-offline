import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  // Interface-only development: run the app, then `npm run dev` for live reload.
  server: { host: "127.0.0.1", port: 3000, proxy: { "/api": "http://127.0.0.1:47615" } },
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
});
