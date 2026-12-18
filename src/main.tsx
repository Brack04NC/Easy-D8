import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import "./styles.css";
import "./real.css";

declare const __EASY_D8_BETA_ORIGIN__: string | null;
const approvedOrigin = __EASY_D8_BETA_ORIGIN__;
const approvedHost = approvedOrigin === null || window.location.origin === approvedOrigin;
const Screen = lazy(import.meta.env.VITE_APP_MODE === "demo" ? () => import("./DemoApp") : () => import("./App"));
createRoot(document.getElementById("root")!).render(<StrictMode><Suspense fallback={<main className="site auth-site"><div className="auth-shell"><h1>Easy-D8</h1><p role="status">Prepariamo il tuo spazio…</p></div></main>}>
  {approvedHost ? <Screen /> : <main className="site auth-site"><div className="auth-shell"><h1>Indirizzo della beta</h1><p>Apri Easy-D8 dall’indirizzo indicato nel tuo invito.</p></div></main>}
</Suspense></StrictMode>);
if (approvedHost && import.meta.env.PROD && !Capacitor.isNativePlatform() && "serviceWorker" in navigator) {
  let registration: Promise<ServiceWorkerRegistration> | undefined;
  const register = () => registration ??= navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: "none" })
    .catch(error => {
      registration = undefined;
      throw error;
    });
  const warn = () => console.warn("Modalità offline non disponibile. L’app può continuare online.");
  const start = () => void register().catch(warn);

  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });

  window.addEventListener("online", async () => {
    try {
      const current = await registration?.catch(() => undefined);
      if (current) await current.update();
      else await register();
    } catch {
      warn();
    }
  });
}
