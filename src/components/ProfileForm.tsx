import { useState, type FormEvent } from "react";
import { call, errorMessage } from "@/lib/firebase/api";
import { GENDERS, INTENTIONS, type Account, type ProfileInput, type PublicProfile } from "@/lib/firebase/models";
import { Pill } from "./ui";
export function ProfileForm({ account, profile, onDone }: { account: Account; profile: PublicProfile | null; onDone?: () => void }) {
  const [input, setInput] = useState<ProfileInput>({ name: profile?.name || "", birthDate: account.birthDate || "", bio: profile?.bio || "", city: profile?.city || "", gender: profile?.gender || "Preferisco non dirlo", intentions: profile?.intentions || [], imageUrl: profile?.imageUrl || "", visible: account.preferences.visible, acceptCommunity: !!account.profileComplete });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  function field<K extends keyof ProfileInput>(key: K, value: ProfileInput[K]) { setInput(old => ({ ...old, [key]: value })); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { await call("saveProfile", input); setNotice("Profilo salvato."); onDone?.(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  const latest = new Date(); latest.setUTCFullYear(latest.getUTCFullYear() - 18);
  return <form className="real-form profile-form" onSubmit={submit}>
    <label>Come vuoi essere chiamato/a?<input autoComplete="nickname" required minLength={2} maxLength={40} value={input.name} onChange={e => field("name", e.target.value)} /></label>
    <label>Data di nascita<input type="date" autoComplete="bday" required max={latest.toISOString().slice(0, 10)} readOnly={!!account.birthDate} value={input.birthDate} onChange={e => field("birthDate", e.target.value)} /><small>Resta privata. Nel profilo compare soltanto l’età. Dopo il salvataggio la data non è modificabile dall’app.</small></label>
    <label>Città<input autoComplete="address-level2" required minLength={2} maxLength={80} value={input.city} onChange={e => field("city", e.target.value)} /><small>Indica la città, senza indirizzo o posizione precisa.</small></label>
    <label>Genere<select value={input.gender} onChange={e => field("gender", e.target.value)}>{GENDERS.map(g => <option key={g}>{g}</option>)}</select></label>
    <label>Una breve bio<textarea maxLength={600} rows={3} value={input.bio} onChange={e => field("bio", e.target.value)} /><small>{input.bio.length}/600</small></label>
    <fieldset><legend>Cosa cerchi?</legend><div className="intention-list">{INTENTIONS.map(item => <Pill key={item} active={input.intentions.includes(item)} onClick={() => field("intentions", input.intentions.includes(item) ? input.intentions.filter(i => i !== item) : [...input.intentions, item])}>{item}</Pill>)}</div></fieldset>
    <label>Foto profilo · URL HTTPS <span className="muted">(facoltativa)</span><input type="url" placeholder="https://…" maxLength={1500} value={input.imageUrl} onChange={e => field("imageUrl", e.target.value)} /><small>Usa l’URL pubblico di una foto tua, senza link privati. Il servizio che ospita la foto può ricevere l’indirizzo IP di chi la visualizza. La beta accetta solo URL, senza caricamento di file.</small></label>
    <label className="checkbox-label"><input type="checkbox" checked={input.visible} onChange={e => field("visible", e.target.checked)} /><span>Mostra il mio profilo in Scopri</span></label>
    <label className="checkbox-label"><input type="checkbox" required checked={input.acceptCommunity} onChange={e => field("acceptCommunity", e.target.checked)} /><span>Accetto i <a href={`${import.meta.env.BASE_URL}terms/`} target="_blank" rel="noopener">termini e le regole della community</a>. Rispetterò i limiti e il consenso degli altri.</span></label>
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-notice" role="status">{notice}</p>}
    <button className="primary-cta" disabled={busy || !input.intentions.length || !input.acceptCommunity}>{busy ? "Salvataggio…" : account.profileComplete ? "Salva profilo" : "Entra in Easy-D8"}</button>
  </form>;
}
