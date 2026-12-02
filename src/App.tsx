import { Component, Suspense, lazy, useState, type ReactNode } from "react";
import { AuthShell as Shell } from "./components/AuthShell";
import { Icon, Logo } from "./components/ui";

const ConnectedAccount = lazy(() => import("./components/AccountFlow"));

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <Shell><Logo /><h1>Qualcosa non ha funzionato.</h1><p>Ricarica l’app e riprova tra poco.</p></Shell>
      : this.props.children;
  }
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
    <small>L’accesso si basa sull’età autodichiarata. La verifica email conferma l’accesso all’indirizzo.</small>
  </Shell>;
  return <Suspense fallback={<Shell><Logo /><p role="status">Prepariamo il tuo spazio…</p></Shell>}>
    <ConnectedAccount />
  </Suspense>;
}

export default function App() {
  return <Boundary><ConnectedApp /></Boundary>;
}
