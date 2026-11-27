import { applicationDefault, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
if (authEmulator || firestoreEmulator) {
  if (!authEmulator || !firestoreEmulator || projectId !== "demo-easy-d8") throw new Error("Gli emulatori richiedono entrambi i servizi e il progetto demo-easy-d8.");
  for (const host of [authEmulator, firestoreEmulator]) if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error("Gli emulatori devono essere locali.");
}

export const firebaseApp = getApps().some(app => app.name === "[DEFAULT]") ? getApp() : initializeApp({
  ...(projectId ? { projectId } : {}),
  ...(authEmulator ? {} : { credential: applicationDefault() }),
});
export const db = getFirestore(firebaseApp);
export const auth = getAuth(firebaseApp);
