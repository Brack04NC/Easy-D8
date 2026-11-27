import { sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { Capacitor } from "@capacitor/core";
import { firebaseServices } from "./client";

export async function login(email: string, password: string) {
  await signInWithEmailAndPassword(firebaseServices().auth, email.trim(), password);
}

export async function logout() {
  await signOut(firebaseServices().auth);
  if (Capacitor.isNativePlatform()) {
    const { FirebaseAuthentication } = await import("@capacitor-firebase/authentication");
    await FirebaseAuthentication.signOut().catch(() => {});
  }
}

export async function resetPassword(email: string) {
  try {
    await sendPasswordResetEmail(firebaseServices().auth, email.trim());
  } catch (error) {
    if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
  }
}

export async function resendVerification() {
  const user = firebaseServices().auth.currentUser;
  if (user) await sendEmailVerification(user);
}
