import { fileURLToPath, URL } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig, loadEnv, type Connect, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { COMMUNITY_VERSION, MATCHING_CONSENT_VERSION } from "./src/lib/domain.ts";

const legalPages = ["privacy", "terms", "support"] as const;
const root = fileURLToPath(new URL(".", import.meta.url));

type BetaApproval = {
  reference: string;
  approvedAt: string;
  firebaseProjectId: string;
  siteOrigin: string;
  communityVersion: string;
  matchingConsentVersion: string;
  documents: Record<typeof legalPages[number], string>;
};

function httpsOrigin(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value;
  } catch {
    return false;
  }
}

function validateBetaApproval(projectId: string) {
  const hashes = legalPages.map(page => {
    const html = readFileSync(new URL(`./public/${page}/index.html`, import.meta.url));
    if (/class\s*=\s*["'][^"']*\bdraft\b|\[[^\]\n]+\]/i.test(html.toString("utf8"))) {
      throw new Error(`Completa la pagina /${page}/ prima di creare la build di rilascio.`);
    }
    return [page, createHash("sha256").update(html).digest("hex")] as const;
  });

  let approval: Partial<BetaApproval> | null;
  try {
    const raw = process.env.EASY_D8_BETA_RELEASE_APPROVAL
      ?? readFileSync(new URL("./.beta-release-approval.json", import.meta.url), "utf8");
    approval = JSON.parse(raw);
  } catch {
    throw new Error("Fornisci il record JSON di approvazione beta seguendo docs/BETA_CLOUDFLARE.md.");
  }
  const approvedAt = typeof approval?.approvedAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(approval.approvedAt)
    ? Date.parse(approval.approvedAt) : NaN;
  if (!approval || typeof approval.reference !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$/.test(approval.reference)
    || !Number.isFinite(approvedAt) || approvedAt > Date.now() || new Date(approvedAt).toISOString().replace(".000Z", "Z") !== approval.approvedAt
    || !httpsOrigin(approval.siteOrigin) || approval.firebaseProjectId !== projectId
    || approval.communityVersion !== COMMUNITY_VERSION || approval.matchingConsentVersion !== MATCHING_CONSENT_VERSION) {
    throw new Error("Il record di approvazione beta deve identificare il progetto Firebase, l'origine HTTPS e le versioni correnti.");
  }
  for (const [page, hash] of hashes) {
    if (approval.documents?.[page] !== hash) {
      throw new Error(`Il contenuto di /${page}/ differisce da quello approvato. Verifica e aggiorna il record di rilascio.`);
    }
  }
  return approval.siteOrigin;
}

function legalDirectoryPages(base: string): Plugin {
  const rootPath = base.endsWith("/") ? base : `${base}/`;
  const paths = new Set(legalPages.map(page => `${rootPath}${page}/`));
  const serveIndex: Connect.NextHandleFunction = (request, _response, next) => {
    if (request.url && (request.method === "GET" || request.method === "HEAD")) {
      const queryStart = request.url.indexOf("?");
      const pathname = queryStart < 0 ? request.url : request.url.slice(0, queryStart);
      if (paths.has(pathname)) {
        const search = queryStart < 0 ? "" : request.url.slice(queryStart);
        request.url = `${pathname}index.html${search}`;
      }
    }
    next();
  };
  return {
    name: "easy-d8-legal-directory-pages",
    configureServer(server) { server.middlewares.use(serveIndex); },
    configurePreviewServer(server) { server.middlewares.use(serveIndex); },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, "VITE_");
  const base = env.VITE_BASE_PATH || "/";
  let betaOrigin: string | null = null;
  if (env.VITE_APP_MODE !== "demo") {
    const required = ["API_KEY", "AUTH_DOMAIN", "PROJECT_ID", "APP_ID"];
    if (required.some(key => !env["VITE_FIREBASE_" + key])) throw new Error("Completa la configurazione Firebase Web, oppure usa npm run build:demo. Leggi docs/BETA_CLOUDFLARE.md.");
  }
  if (mode === "beta") {
    if (env.VITE_APP_MODE !== "connected" || env.VITE_FIREBASE_USE_EMULATORS === "true" || env.VITE_FIREBASE_PROJECT_ID.startsWith("demo-") || (env.VITE_BASE_PATH && env.VITE_BASE_PATH !== "/")) {
      throw new Error("La beta Cloudflare richiede la modalità connected, un progetto Firebase reale e il percorso /.");
    }
    betaOrigin = validateBetaApproval(env.VITE_FIREBASE_PROJECT_ID);
  }
  return {
    base,
    define: { __EASY_D8_BETA_ORIGIN__: JSON.stringify(betaOrigin) },
    plugins: [react(), legalDirectoryPages(base)],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { port: 5173, strictPort: true, allowedHosts: ["terminal.local"] },
    preview: { port: 4173, strictPort: true, allowedHosts: ["terminal.local"] },
    build: { outDir: mode === "beta" ? "dist-beta" : "dist", emptyOutDir: true, sourcemap: false },
  };
});
