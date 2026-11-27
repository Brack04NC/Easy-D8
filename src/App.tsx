import { Component, useState, type ReactNode } from "react";
import DemoApp from "./DemoApp";
import { AuthScreen } from "./components/AuthScreen";
import { BetaLinks } from "./components/BetaLinks";
import { DatingApp } from "./components/DatingApp";
import { ProfileForm } from "./components/ProfileForm";
import { Icon, Logo } from "./components/ui";
import { SessionProvider, useSession } from "./hooks/use-session";
import { hasPartialFirebaseConfig, isFirebaseConfigured } from "./lib/firebase/client";
import { logout, resendVerification } from "./lib/firebase/authentication";
import { errorMessage } from "./lib/firebase/api";

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <Shell><Logo /><h1>Qualcosa non ha funzionato.</h1><p>Ricarica l’app e riprova tra poco.</p></Shell>
      : this.props.children;
  }
}

function Shell({ children }: { children: ReactNode }) {
  return <main className="site auth-site">
    <div className="ambient ambient--one" />
    <div className="ambient ambient--two" />
    <div className="auth-shell">{children}<BetaLinks /></div>
  </main>;
}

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

  if (session.stage === "signed-out") return <Shell><AuthScreen /></Shell>;

  if (session.account?.status === "blocked" || session.account?.status === "deleting") {
    return <Shell>
      <Logo />
      <h1>{session.account.status === "blocked" ? "Account bloccato" : "Account in eliminazione"}</h1>
      <p>{session.account.moderationReason || "Questo account non può accedere alla community."}</p>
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
      <p>Controlla di aver usato l’indirizzo associato al tuo invito. Per assistenza usa il link Supporto.</p>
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

  if (!session.account.profileComplete && !(session.account.role === "admin" && session.adminClaim)) {
    return <Shell>
      <Logo />
      <h1>Completa il profilo</h1>
      <p>La data di nascita resta privata. Puoi consultare l’informativa privacy prima di salvare.</p>
      <ProfileForm account={session.account} profile={session.profile} />
      {actionError}
      {signOut}
    </Shell>;
  }

  if (session.account.status !== "active") {
    return <Shell>
      <Logo />
      <p>Stiamo attivando il tuo profilo.</p>
      {actionError}
      <button className="primary-cta" disabled={busy} onClick={() => void run(session.refresh)}>Aggiorna</button>
      {signOut}
    </Shell>;
  }

  return <DatingApp key={session.user.uid} />;
}

function ConnectedApp() {
  const [ageAccepted, setAgeAccepted] = useState(() => { try { return localStorage.getItem("easy-d8-real-18plus-v1") === "yes"; } catch { return false; } });
  if (!ageAccepted) return <Shell>
    <Logo />
    <span className="gradient-icon"><Icon name="shield" size={34} /></span>
    <h1>Una beta per maggiorenni</h1>
    <p>Easy-D8 è riservata a persone dai 18 anni. Ogni connessione parte da intenzioni chiare, rispetto e consenso libero.</p>
    <button className="primary-cta" onClick={() => {
      try { localStorage.setItem("easy-d8-real-18plus-v1", "yes"); } catch { /* Session-only gate. */ }
      setAgeAccepted(true);
    }}>Ho almeno 18 anni</button>
    <a className="text-button exit-link" href="https://www.google.com">Esci</a>
    <small>L’età sarà controllata sulla data di nascita dichiarata.</small>
  </Shell>;
  return <SessionProvider><AccountFlow /></SessionProvider>;
}

export default function App() {
  if (import.meta.env.VITE_APP_MODE === "demo") return <><div className="demo-mode-note">Demo · persone e interazioni fittizie</div><DemoApp /></>;
  if (hasPartialFirebaseConfig) return <Shell><Logo /><h1>Manca parte della configurazione Firebase.</h1><p>Completa .env.local seguendo docs/FIREBASE_SETUP.md e ricompila.</p></Shell>;
  if (!isFirebaseConfigured) return <><div className="demo-mode-note">Modalità demo · Per attivare account, database e admin configura Firebase.</div><DemoApp /></>;
  return <Boundary><ConnectedApp /></Boundary>;
}
