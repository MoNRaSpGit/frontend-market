// Solo para ver el proyecto en local (NO se sube): reenvia /api al backend de
// Render sacando el encabezado Origin, porque el backend no acepta localhost.
import { defineConfig, mergeConfig } from "vite";
import base from "./vite.config";

export default defineConfig((env) =>
  mergeConfig(typeof base === "function" ? base(env) : base, {
    server: {
      proxy: {
        "/api": {
          target: "https://saasproback.onrender.com",
          changeOrigin: true,
          secure: true,
          configure: (proxy: { on: (event: string, cb: (req: { removeHeader: (name: string) => void }) => void) => void }) => {
            proxy.on("proxyReq", (req) => {
              req.removeHeader("origin");
              req.removeHeader("referer");
            });
          }
        }
      }
    }
  })
);
