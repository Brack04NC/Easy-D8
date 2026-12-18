import { useRef, useState, type FormEvent } from "react";
import { login, resetPassword } from "@/lib/firebase/authentication";
import { errorMessage } from "@/lib/firebase/api";
import { Icon, Logo } from "./ui";

export function AuthScreen() {
  const [reset, setReset] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const emailField = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (reset) {
        await resetPassword(email);
        setNotice("Se l’email corrisponde a un account, riceverai un link per impostare o reimpostare la password.");
      } else {
        await login(email, password);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return <section className="auth-card">
    <Logo />
    <h1>{reset ? "Imposta o recupera la password" : "Accedi alla beta privata"}</h1>
    <p>{reset ? "Inserisci l’indirizzo email associato al tuo invito." : "Usa l’indirizzo email del tuo invito. Al primo accesso, imposta la password."}</p>
    <form className="real-form" onSubmit={submit}>
      <label>Email<input ref={emailField} type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></label>
      {!reset && <label>Password<input type="password" autoComplete="current-password" maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} /></label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}
      <button className="primary-cta" disabled={busy}>{busy ? "Attendi…" : reset ? "Invia link" : "Accedi"}<Icon name="chevron" size={20} /></button>
    </form>
    <button type="button" className="text-button" disabled={busy} onClick={() => {
      setReset(!reset);
      setPassword("");
      setError("");
      setNotice("");
      emailField.current?.focus();
    }}>{reset ? "Torna all’accesso" : "Imposta o recupera la password"}</button>
  </section>;
}
