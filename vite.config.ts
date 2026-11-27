import { fileURLToPath, URL } from "node:url";
import { readFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  if (env.VITE_APP_MODE !== "demo") {
    const required = ["API_KEY", "AUTH_DOMAIN", "PROJECT_ID", "APP_ID"];
    if (required.some(key => !env["VITE_FIREBASE_" + key])) throw new Error("Completa la configurazione Firebase Web, oppure usa npm run build:demo. Leggi docs/BETA_CLOUDFLARE.md.");
  }
  if (mode === "beta") {
    if (env.VITE_APP_MODE !== "connected" || env.VITE_FIREBASE_USE_EMULATORS === "true" || env.VITE_FIREBASE_PROJECT_ID.startsWith("demo-") || (env.VITE_BASE_PATH && env.VITE_BASE_PATH !== "/")) {
      throw new Error("La beta Cloudflare richiede la modalità connected, un progetto Firebase reale e il percorso /.");
    }
    for (const page of ["privacy", "terms", "support"]) {
      const html = readFileSync(new URL("./public/" + page + "/index.html", import.meta.url), "utf8");
      if (/class=["']draft["']|\[[^\]\n]+\]/.test(html)) {
        throw new Error("Completa la pagina /" + page + "/ prima di creare la build di rilascio.");
      }
    }
  }
  return {
    base: env.VITE_BASE_PATH || "/",
    plugins: [react()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { port: 5173, strictPort: true, allowedHosts: ["terminal.local"] },
    preview: { port: 4173, strictPort: true, allowedHosts: ["terminal.local"] },
    build: { outDir: "dist", emptyOutDir: true, sourcemap: false },
  };
});
