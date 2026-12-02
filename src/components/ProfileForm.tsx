import { useState, type FormEvent } from "react";
import { call, errorMessage } from "@/lib/firebase/api";
import { AVATAR_IDS, COMMUNITY_VERSION, matchingConsentIsCurrent } from "@/lib/domain";
import { GENDERS, INTENTIONS, type Account, type ProfileInput, type PublicProfile } from "@/lib/firebase/models";
import { BetaAvatar } from "./BetaAvatar";
import { Pill } from "./ui";

const avatarNames = { violet: "Viola", rose: "Rosa", blue: "Blu", green: "Verde" };

export function ProfileForm({ account, profile, onDone }: {
  account: Account;
  profile: PublicProfile | null;
  onDone?: () => void;
}) {
  const currentConsent = matchingConsentIsCurrent(account);
  const isEditing = currentConsent && account.profileComplete && profile?.schemaVersion === 3;
  const [input, setInput] = useState<ProfileInput>({
    name: profile?.name || "",
    birthDate: account.birthDate || "",
    bio: profile?.bio || "",
    city: profile?.city || "",
    gender: profile?.gender || "Preferisco non dirlo",
    intentions: profile?.intentions || [],
    avatarId: profile?.avatarId || "violet",
    visible: account.preferences.visible,
    acceptCommunity: account.communityVersion === COMMUNITY_VERSION,
    acceptMatching: currentConsent,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function field<K extends keyof ProfileInput>(key: K, value: ProfileInput[K]) {
    setInput(old => ({ ...old, [key]: value }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { visible, ...fields } = input;
      await call("saveProfile", isEditing ? fields : { ...fields, visible });
      setNotice("Profilo salvato.");
      onDone?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const latest = new Date();
  latest.setUTCFullYear(latest.getUTCFullYear() - 18);

  return <form className="real-form profile-form" onSubmit={submit}>
    <label>Come vuoi essere chiamato/a?<input autoComplete="nickname" required minLength={2} maxLength={40} value={input.name} onChange={e => field("name", e.target.value)} /></label>
    <label>Data di nascita<input type="date" autoComplete="bday" required max={latest.toISOString().slice(0, 10)} readOnly={Boolean(account.birthDate)} value={input.birthDate} onChange={e => field("birthDate", e.target.value)} /><small>La data resta privata. Nel profilo compare soltanto l’età dichiarata.</small></label>
    <label>Città<input autoComplete="address-level2" required minLength={2} maxLength={80} value={input.city} onChange={e => field("city", e.target.value)} /><small>Indica soltanto il nome della città.</small></label>
    <label>Genere<select value={input.gender} onChange={e => field("gender", e.target.value)}>{GENDERS.map(gender => <option key={gender}>{gender}</option>)}</select></label>
    <label>Una breve bio<textarea maxLength={600} rows={3} value={input.bio} onChange={e => field("bio", e.target.value)} /><small>{input.bio.length}/600</small></label>
    <fieldset>
      <legend>Cosa cerchi? (facoltativo)</legend>
      <div className="intention-list">
        {INTENTIONS.map(intent => <Pill key={intent} active={input.intentions.includes(intent)} onClick={() => field("intentions", input.intentions.includes(intent)
          ? input.intentions.filter(item => item !== intent)
          : [...input.intentions, intent])}>{intent}</Pill>)}
      </div>
    </fieldset>
    <fieldset>
      <legend>Avatar</legend>
      <div className="avatar-options">
        {AVATAR_IDS.map(avatar => <label className="avatar-option" key={avatar}>
          <input type="radio" name="profile-avatar" value={avatar} checked={input.avatarId === avatar} onChange={() => field("avatarId", avatar)} />
          <BetaAvatar avatarId={avatar} name={input.name} />
          <span>{avatarNames[avatar]}</span>
        </label>)}
      </div>
    </fieldset>
    {!isEditing && <label className="checkbox-label">
      <input type="checkbox" checked={input.visible} onChange={e => field("visible", e.target.checked)} />
      <span>Mostra il mio profilo in Scopri</span>
    </label>}
    <label className="checkbox-label">
      <input type="checkbox" required checked={input.acceptCommunity} onChange={e => field("acceptCommunity", e.target.checked)} />
      <span>Accetto i <a href={`${import.meta.env.BASE_URL}terms/`} target="_blank" rel="noopener">termini e le regole della community</a>.</span>
    </label>
    <label className="checkbox-label">
      <input type="checkbox" required checked={input.acceptMatching} onChange={e => field("acceptMatching", e.target.checked)} />
      <span>Acconsento espressamente al trattamento delle mie preferenze e intenzioni, che possono rivelare il mio orientamento sessuale o aspetti della mia vita sessuale, per suggerirmi profili e consentirmi di esprimere interesse, fare match e usare la chat.</span>
    </label>
    <small>Il consenso è facoltativo e puoi ritirarlo da Profilo. Le funzioni Scopri, Match e Chat richiedono il consenso. Leggi l’<a href={`${import.meta.env.BASE_URL}privacy/`} target="_blank" rel="noopener">informativa privacy</a>.</small>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="form-notice" role="status">{notice}</p>}
    <button className="primary-cta" disabled={busy || !input.acceptCommunity || !input.acceptMatching}>
      {busy ? "Salvataggio…" : currentConsent && account.profileComplete ? "Salva profilo" : "Entra in Easy-D8"}
    </button>
  </form>;
}
