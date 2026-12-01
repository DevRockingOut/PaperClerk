import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const ROOT = resolve(import.meta.dirname, "../..");

export default defineConfig(({ mode }) => {
  // The API reads PORT from the root .env; the proxy follows it.
  const env = loadEnv(mode, ROOT, "");
  const apiPort = process.env.PORT ?? env.PORT ?? "3000";
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api": {
          target: `http://localhost:${apiPort}`,
          rewrite: (path) => path.replace(/^\/api/, ""),
        },
      },
    },
  };
});
