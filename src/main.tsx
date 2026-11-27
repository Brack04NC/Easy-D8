import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import "./styles.css";
import "./real.css";
const Screen = lazy(import.meta.env.VITE_APP_MODE === "demo" ? () => import("./DemoApp") : () => import("./App"));
createRoot(document.getElementById("root")!).render(<StrictMode><Suspense fallback={<main className="site auth-site"><div className="auth-shell"><h1>Easy-D8</h1><p role="status">Prepariamo il tuo spazio…</p></div></main>}>
  {import.meta.env.VITE_APP_MODE === "demo" && <div className="demo-mode-note">Demo · persone e interazioni fittizie</div>}<Screen />
</Suspense></StrictMode>);
if (import.meta.env.PROD && !Capacitor.isNativePlatform() && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { void navigator.serviceWorker.register("./sw.js").catch(() => console.warn("Installazione offline non disponibile. L’app può continuare online.")); });
}
