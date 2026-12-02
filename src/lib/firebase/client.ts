import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectFirestoreEmulator as connectLookupEmulator, getFirestore as getLookupFirestore } from "firebase/firestore/lite";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { Capacitor } from "@capacitor/core";

const emulator = import.meta.env.VITE_FIREBASE_USE_EMULATORS === "true";
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || (emulator ? "demo-api-key" : ""),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || (emulator ? "demo-easy-d8.firebaseapp.com" : ""),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || (emulator ? "demo-easy-d8" : ""),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || (emulator ? "demo-app-id" : ""),
};
export const isFirebaseConfigured = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
export const usingEmulators = emulator;
let services: ReturnType<typeof createServices> | undefined;
function createServices() {
  if (!isFirebaseConfigured) throw new Error("Configura Firebase seguendo docs/FIREBASE_SETUP.md.");
  if (emulator && config.projectId !== "demo-easy-d8") throw new Error("Gli emulatori sono limitati al progetto demo-easy-d8.");
  const app = getApps().length ? getApp() : initializeApp(config);
  const auth = getAuth(app);
  auth.languageCode = "it";
  const db = getFirestore(app); // Memory cache: no persistent copies of chats on this device.
  const lookupDb = getLookupFirestore(app); // Exact server reads for eligibility after a revision.
  let appCheck: ReturnType<typeof initializeAppCheck> | undefined;
  if (emulator) {
    const host = import.meta.env.VITE_FIREBASE_EMULATOR_HOST || "127.0.0.1";
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8180);
    connectLookupEmulator(lookupDb, host, 8180);
  } else if (import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY && !Capacitor.isNativePlatform()) {
    appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
  }
  return { app, auth, db, lookupDb, appCheck };
}
export function firebaseServices() { return services ??= createServices(); }
