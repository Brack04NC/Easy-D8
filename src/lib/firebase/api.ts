import { firebaseServices } from "./client";
import { createOperations } from "./operations";
let invoke: ReturnType<typeof createOperations> | undefined;
export async function call<T = { ok: boolean }>(name: string, data: unknown = {}): Promise<T> {
  return (invoke ??= createOperations(firebaseServices()))(name, data) as Promise<T>;
}
export function errorMessage(error: unknown) {
  const e = error as { code?: string; message?: string; name?: string };
  const messages: Record<string, string> = {
    "auth/invalid-credential": "Email o password non corrette.",
    "auth/invalid-login-credentials": "Email o password non corrette.",
    "auth/user-not-found": "Email o password non corrette.",
    "auth/wrong-password": "Email o password non corrette.",
    "auth/invalid-email": "Controlla l’indirizzo email.",
    "auth/user-disabled": "L’account è stato disabilitato.",
    "auth/too-many-requests": "Troppe richieste. Attendi qualche minuto e riprova.",
    "auth/network-request-failed": "Connessione non disponibile. Riprova.",
    "auth/unauthorized-domain": "L’accesso da questo sito non è ancora disponibile. Contatta il supporto.",
    "auth/operation-not-allowed": "L’accesso con email non è disponibile. Contatta il supporto.",
    "permission-denied": "Operazione non autorizzata. Controlla lo stato dell’account o riprova dopo aver verificato l’email.",
    "unavailable": "Firebase non è raggiungibile. Controlla la connessione e riprova.",
    "resource-exhausted": "Limite di operazioni raggiunto. Attendi e riprova.",
    "failed-precondition": "Operazione non disponibile: verifica la configurazione e completa il profilo.",
  };
  if (e.name === "AppError" || e.name === "InputError") return e.message || "Operazione non completata.";
  if (e.code && messages[e.code]) return messages[e.code];
  return "Operazione non completata. Controlla la connessione e riprova.";
}
