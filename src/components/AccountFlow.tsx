import { useState } from "react";
import { AuthScreen } from "./AuthScreen";
import { DatingApp } from "./DatingApp";
import { PrivacySettings } from "./PrivacySettings";
import { ProfileForm } from "./ProfileForm";
import { Icon, Logo } from "./ui";
import { AuthShell as Shell } from "./AuthShell";
import { SessionProvider, useSession } from "@/hooks/use-session";
import { isFirebaseConfigured } from "@/lib/firebase/client";
import { logout, resendVerification } from "@/lib/firebase/authentication";
import { errorMessage } from "@/lib/firebase/api";
import { matchingConsentIsCurrent } from "@/lib/domain";

function AccountFlow() {
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const signOut = <button className="text-button" disabled={busy} onClick={() => void run(logout)}>Esci dall’account</button>;
  const actionError = error && <p className="form-error" role="alert">{error}</p>;
  const supportUrl = `${import.meta.env.BASE_URL}support/`;

  if (session.stage === "signed-out") return <Shell>
    <AuthScreen />
    <p>Per verificare l’esito di una cancellazione, usa <a href={supportUrl}>Supporto e cancellazione</a>.</p>
  </Shell>;

  if (session.account?.status === "blocked" || session.account?.status === "deleting") {
    return <Shell>
      <Logo />
      <h1>{session.account.status === "blocked" ? "Account bloccato" : "Account in eliminazione"}</h1>
      <p>{session.account.moderationReason || "Questo account non può accedere alla community."}</p>
      {session.user && <PrivacySettings
        key={session.user.uid}
        uid={session.user.uid}
        hasMatchingConsent={session.account.status === "blocked" && matchingConsentIsCurrent(session.account)}
        allowRequests={session.account.status !== "deleting"}
      />}
      {actionError}
      {signOut}
    </Shell>;
  }

  if (session.error) {
    return <Shell>
      <Logo />
      <h1>{session.stage === "checking-invite" ? "Non riusciamo a verificare l’invito" : "Connessione da verificare"}</h1>
      <p className="form-error" role="alert">{session.error}</p>
      {actionError}
      <button className="primary-cta" disabled={busy} onClick={() => void run(session.refresh)}>Riprova</button>
      {signOut}
    </Shell>;
  }

  if (session.stage === "loading" || session.stage === "checking-invite") {
    return <Shell>
      <Logo />
      <p role="status">{session.stage === "checking-invite" ? "Verifichiamo il tuo invito…" : "Prepariamo il tuo spazio…"}</p>
      {actionError}
      {session.user && signOut}
    </Shell>;
  }

  if (session.stage === "password-required") {
    return <Shell>
      <Logo />
      <h1>Accedi con email e password</h1>
      <p>Esci e usa l’indirizzo email del tuo invito. Puoi impostare la password dalla schermata di accesso.</p>
      {actionError}
      {signOut}
    </Shell>;
  }

  if (session.stage === "verify-email") {
    return <Shell>
      <Logo />
      <span className="gradient-icon"><Icon name="shield" size={28} /></span>
      <h1>Verifica la tua email</h1>
      <p>Invia il link di verifica a <strong>{session.user?.email}</strong>, poi conferma l’indirizzo dal messaggio ricevuto.</p>
      <p>La verifica conferma che puoi accedere a questo indirizzo email. L’età resta autodichiarata.</p>
      {notice && <p className="form-notice" role="status">{notice}</p>}
      {actionError}
      <button className="primary-cta" disabled={busy} onClick={() => void run(async () => {
        await resendVerification();
        setNotice("Email inviata. Controlla anche lo spam.");
      })}>Invia link di verifica</button>
      <button className="outline-button" disabled={busy} onClick={() => void run(async () => {
        await session.refresh();
        if (!session.user?.emailVerified) setNotice("Se hai già confermato l’indirizzo, attendi qualche secondo e riprova.");
      })}>Ho verificato l’email</button>
      {signOut}
    </Shell>;
  }

  if (session.stage === "invite-required") {
    return <Shell>
      <Logo />
      <h1>L’invito alla beta non è attivo</h1>
      <p>Controlla di aver usato l’indirizzo associato all’invito. Puoi usare <a href={supportUrl}>Supporto e cancellazione</a> per ritirare il consenso, esercitare i diritti sui dati o verificare una richiesta già inviata.</p>
      {actionError}
      {signOut}
    </Shell>;
  }

  if (!session.account || !session.user) {
    return <Shell>
      <Logo />
      <h1>Account non disponibile</h1>
      <p>Il collegamento ai dati non è disponibile. Riprova tra poco.</p>
      {actionError}
      <button className="primary-cta" disabled={busy} onClick={() => void run(session.refresh)}>Riprova</button>
      {signOut}
    </Shell>;
  }

  const isAdmin = session.account.role === "admin" && session.adminClaim;
  const hasMatchingConsent = matchingConsentIsCurrent(session.account);
  if (!isAdmin && (!session.account.profileComplete || !hasMatchingConsent || session.profile?.schemaVersion !== 3)) {
    return <Shell>
      <Logo />
      <h1>{session.account.matchingConsent?.withdrawnAt ? "Riattiva il profilo" : "Completa il profilo"}</h1>
      <p>La data di nascita resta privata. Puoi consultare l’informativa privacy prima di salvare.</p>
      <ProfileForm key={session.user.uid} account={session.account} profile={session.profile} />
      <PrivacySettings key={`${session.user.uid}-settings`} uid={session.user.uid} hasMatchingConsent={hasMatchingConsent} />
      {actionError}
      {signOut}
    </Shell>;
  }

  if (session.account.status !== "active") {
    return <Shell>
      <Logo />
      <p>Stiamo attivando il tuo profilo.</p>
      <PrivacySettings key={session.user.uid} uid={session.user.uid} hasMatchingConsent={hasMatchingConsent} />
      {actionError}
      <button className="primary-cta" disabled={busy} onClick={() => void run(session.refresh)}>Aggiorna</button>
      {signOut}
    </Shell>;
  }

  return <DatingApp key={session.user.uid} />;
}

export default function ConnectedAccount() {
  if (!isFirebaseConfigured) return <Shell><Logo /><h1>Configurazione Firebase incompleta</h1><p>Completa la configurazione Firebase e ricompila l’app.</p></Shell>;
  return <SessionProvider><AccountFlow /></SessionProvider>;
}
