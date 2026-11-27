import { useEffect, useMemo, useState, type FormEvent } from "react";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { useSession } from "@/hooks/use-session";
import { useLiveData } from "@/hooks/use-live-data";
import { useAndroidBack } from "@/lib/native";
import { firebaseServices, usingEmulators } from "@/lib/firebase/client";
import { logout } from "@/lib/firebase/authentication";
import { call, errorMessage } from "@/lib/firebase/api";
import { GENDERS, INTENTIONS, type Match, type Message, type Preferences, type PublicProfile } from "@/lib/firebase/models";
import { AdminPanel } from "./AdminPanel";
import { BetaLinks } from "./BetaLinks";
import { Dialog } from "./Dialog";
import { ProfileForm } from "./ProfileForm";
import { Icon, Logo, Pill, type IconName } from "./ui";
type Tab = "discover" | "matches" | "messages" | "profile" | "admin";
function photo(profile: { imageUrl: string }) { return profile.imageUrl || "./favicon.svg"; }
function Chat({ match, uid, onClose, onSafety }: { match: Match; uid: string; onClose: () => void; onSafety: (target: string) => void }) {
  const [messages, setMessages] = useState<Message[]>([]); const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const otherUid = match.members.find(id => id !== uid)!; const other = match.memberProfiles[otherUid];
  useEffect(() => {
    setMessages([]); setError("");
    const messages = query(collection(firebaseServices().db, "matches", match.id, "messages"), orderBy("createdAt", "desc"), limit(100));
    return onSnapshot(messages, { includeMetadataChanges: true }, snapshot => {
      setMessages(snapshot.metadata.fromCache ? [] : snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Message)).reverse());
    }, e => {
      setMessages([]);
      setError(errorMessage(e));
    });
  }, [match.id]);
  async function send(event: FormEvent) {
    event.preventDefault(); if (!draft.trim()) return;
    setBusy(true); setError("");
    try { await call("sendMessage", { matchId: match.id, text: draft.trim(), messageId: crypto.randomUUID() }); setDraft(""); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <div className="chat-view"><header className="chat-person"><button type="button" className="icon-button back-button" aria-label="Torna ai messaggi" onClick={onClose}><Icon name="chevron" /></button><img src={photo(other)} alt="" referrerPolicy="no-referrer" /><span><strong>{other.name}</strong><small>Intesa reciproca</small></span><button className="icon-button" aria-label="Blocca o segnala" onClick={() => onSafety(otherUid)}><Icon name="shield" /></button></header><div className="consent-banner"><Icon name="shield" size={18} /><span>Un match non implica consenso. Parlate dei vostri limiti.</span></div><div className="chat-messages">{!messages.length && !error && <p className="muted">Inizia con un saluto, senza pressioni.</p>}{messages.map(message => <div key={message.id} className={`message-bubble${message.senderUid === uid ? " message-bubble--me" : ""}`}><p>{message.text}</p><time>{message.createdAt?.toDate().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) || ""}</time></div>)}</div>{error && <p className="form-error" role="alert">{error}</p>}<form className="message-form" onSubmit={send}><input aria-label="Il tuo messaggio" maxLength={2000} disabled={busy} value={draft} onChange={e => setDraft(e.target.value)} placeholder="Scrivi con rispetto…" /><button type="submit" className="send-button" disabled={busy || !draft.trim()} aria-label="Invia messaggio"><Icon name="send" size={20} /></button></form><small className="muted">Gli ultimi 100 messaggi, aggiornati in tempo reale.</small></div>;
}
function Filters({ value, onSave, onClose }: { value: Preferences; onSave: (value: Preferences) => Promise<void>; onClose: () => void }) {
  const [draft, setDraft] = useState(value); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); try { await onSave(draft); onClose(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } }
  return <Dialog title="Le tue preferenze" onClose={onClose}><form className="real-form" onSubmit={submit}><div className="form-two-columns"><label>Età minima<input type="number" min={18} max={draft.ageMax} required value={draft.ageMin} onChange={e => setDraft(old => ({ ...old, ageMin: Number(e.target.value) }))} /></label><label>Età massima<input type="number" min={draft.ageMin} max={99} required value={draft.ageMax} onChange={e => setDraft(old => ({ ...old, ageMax: Number(e.target.value) }))} /></label></div><label>Genere<select value={draft.gender} onChange={e => setDraft(old => ({ ...old, gender: e.target.value }))}><option>Tutti</option>{GENDERS.map(g => <option key={g}>{g}</option>)}</select></label><label>Città<input maxLength={80} value={draft.city} onChange={e => setDraft(old => ({ ...old, city: e.target.value }))} placeholder="Tutte le città" /></label><fieldset><legend>Almeno un’intenzione in comune</legend><div className="intention-list">{INTENTIONS.map(item => <Pill key={item} active={draft.intentions.includes(item)} onClick={() => setDraft(old => ({ ...old, intentions: old.intentions.includes(item) ? old.intentions.filter(i => i !== item) : [...old.intentions, item] }))}>{item}</Pill>)}</div><small>Lascia tutte deselezionate per includere ogni intenzione.</small></fieldset>{error && <p className="form-error" role="alert">{error}</p>}<button className="primary-cta" disabled={busy}>{busy ? "Salvataggio…" : "Salva preferenze"}</button></form></Dialog>;
}
export function DatingApp() {
  const { user, account, profile, adminClaim } = useSession(); const uid = user!.uid;
  const live = useLiveData(uid); const [tab, setTab] = useState<Tab>(account!.role === "admin" && adminClaim ? "admin" : "discover");
  const [index, setIndex] = useState(0); const [filters, setFilters] = useState(false); const [edit, setEdit] = useState(false);
  const [safety, setSafety] = useState<string | null>(null); const [reason, setReason] = useState("");
  const [chatId, setChatId] = useState<string | null>(null); const [matched, setMatched] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [toast, setToast] = useState("");
  const [savedOnly, setSavedOnly] = useState(false); const admin = account!.role === "admin" && adminClaim;
  const prefs = account!.preferences;
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(""), 4500); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => { if (tab === "admin" && !admin) setTab("profile"); }, [admin, tab]);
  const blocked = useMemo(() => new Set(live.blocks?.map(block => block.fromUid === uid ? block.toUid : block.fromUid)), [live.blocks, uid]);
  const myBlocks = live.blocks?.filter(block => block.fromUid === uid) ?? [];
  const city = prefs.city.trim().toLocaleLowerCase();
  const discovered = live.blocks ? live.profiles.filter(person =>
    person.uid !== uid &&
    !blocked.has(person.uid) &&
    (savedOnly ? live.saved.includes(person.uid) : !live.passes.includes(person.uid)) &&
    person.age >= prefs.ageMin && person.age <= prefs.ageMax &&
    (prefs.gender === "Tutti" || person.gender === prefs.gender) &&
    (!city || person.city.toLocaleLowerCase() === city) &&
    (!prefs.intentions.length || person.intentions.some(intent => prefs.intentions.includes(intent)))
  ) : [];
  const current = discovered[index % Math.max(discovered.length, 1)];
  const matches = live.blocks ? live.matches.filter(match => match.status === "active" && !match.members.some(id => blocked.has(id))) : [];
  const chat = matches.find(match => match.id === chatId);
  const blockedChat = chatId && chatId.split("~").some(id => blocked.has(id));
  const blockedMatch = matched && matched.split("~").some(id => blocked.has(id));
  useEffect(() => {
    if (blockedChat) setChatId(null);
    if (blockedMatch) setMatched(null);
  }, [blockedChat, blockedMatch]);
  useAndroidBack(() => {
    if (matched) { setMatched(null); return true; } if (safety) { setSafety(null); return true; }
    if (filters) { setFilters(false); return true; } if (edit) { setEdit(false); return true; }
    if (chatId) { setChatId(null); return true; } if (tab !== "discover") { setTab("discover"); return true; } return false;
  });
  async function run(action: () => Promise<void>) { setBusy(true); setError(""); try { await action(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } }
  async function interested(person: PublicProfile) {
    const result = await call<{ matched: boolean; matchId: string | null }>("likeProfile", { targetUid: person.uid });
    if (result.matched && result.matchId) setMatched(result.matchId); else { setToast("Interesse inviato. Il match nasce se anche l’altra persona ricambia."); setIndex(old => old + 1); }
  }
  const nav: { id: Tab; label: string; icon: IconName }[] = [{ id: "discover", label: "Scopri", icon: "compass" }, { id: "matches", label: "Match", icon: "heart" }, { id: "messages", label: "Chat", icon: "message" }, { id: "profile", label: "Profilo", icon: "profile" }, ...(admin ? [{ id: "admin" as const, label: "Admin", icon: "shield" as const }] : [])];
  return <main className="site real-site"><div className="ambient ambient--one" /><div className="ambient ambient--two" /><aside className="desktop-note"><Logo /><p>Intenzioni chiare.<br />Intesa reciproca.</p><small>Consenso, rispetto e libertà di cambiare idea.</small></aside><div className="app-shell"><header className="app-header"><Logo compact /><div className="header-actions"><span className="live-indicator">{usingEmulators ? "Test locale" : "Connessa"}</span><button className="icon-button" aria-label="Apri il centro sicurezza" onClick={() => { setSafety("general"); setReason(""); }}><Icon name="shield" /></button></div></header><div className="screen-scroll">
    {(error || live.error) && <p className="form-error" role="alert">{error || live.error}</p>}
    {tab === "discover" && <section className="discover-view"><div className="section-heading"><div><span className="eyebrow">LA TUA PROSSIMA INTESA</span><h1>Scopri chi ti va.</h1></div><button className="icon-button" aria-label="Modifica filtri" onClick={() => setFilters(true)}><Icon name="filter" /></button></div><div className="discover-controls"><Pill active={!savedOnly} onClick={() => { setSavedOnly(false); setIndex(0); }}>Per te</Pill><Pill active={savedOnly} onClick={() => { setSavedOnly(true); setIndex(0); }}>Salvati · {live.saved.length}</Pill><span className="muted">{prefs.ageMin}–{prefs.ageMax} anni</span></div>
      {!account!.preferences.visible && <p className="source-banner">Il tuo profilo è nascosto. Rendilo visibile dal Profilo per inviare interessi.</p>}
      {current ? <><article className="profile-card"><img className="profile-card__image" src={photo(current)} alt={`Profilo di ${current.name}`} referrerPolicy="no-referrer" onError={e => { e.currentTarget.onerror = null; e.currentTarget.src = "./favicon.svg"; }} /><div className="profile-card__shade" /><button className="profile-more icon-button" aria-label="Blocca o segnala il profilo" onClick={() => { setSafety(current.uid); setReason(""); }}><Icon name="more" /></button><div className="profile-card__content"><span className="profile-location"><Icon name="location" size={15} />{current.city}</span><h2>{current.name}<span>, {current.age}</span></h2><p>{current.bio || "Meglio conoscersi, con rispetto."}</p><div className="intention-list">{current.intentions.map(i => <Pill key={i}>{i}</Pill>)}</div></div></article><div className="secondary-actions"><button disabled={busy} onClick={() => void run(async () => { await call("passProfile", { targetUid: current.uid }); setIndex(0); })}><Icon name="close" />Passa</button><button disabled={busy} onClick={() => void run(async () => { const saved = !live.saved.includes(current.uid); await call("setSaved", { targetUid: current.uid, saved }); setToast(saved ? "Profilo salvato" : "Profilo rimosso dai salvati"); })}><Icon name="bookmark" />{live.saved.includes(current.uid) ? "Salvato" : "Salva"}</button></div><button className="primary-cta" disabled={busy || !prefs.visible || !profile} onClick={() => void run(() => interested(current))}><Icon name="heart" />{busy ? "Attendi…" : "Mi interessa"}<Icon name="spark" size={18} /></button></> : <div className="empty-state"><Icon name="compass" size={40} /><h3>{(live.loading || !live.blocks) ? "Caricamento profili…" : "Ancora nessuna intesa qui."}</h3><p>{(live.loading || !live.blocks) ? "Ci siamo quasi." : "Prova altre preferenze o torna quando nuove persone si saranno iscritte."}</p><button className="outline-button" onClick={() => setFilters(true)}>Modifica filtri</button>{live.passes.length > 0 && <button className="text-button" disabled={busy} onClick={() => void run(async () => { await call("resetPasses"); setIndex(0); })}>Rivedi i profili passati</button>}</div>}
      {live.hasMore && <button className="text-button" disabled={live.loading} onClick={live.loadMore}>Carica altri profili</button>}<div className="consent-banner"><Icon name="shield" size={20} /><span><strong>Prima viene il consenso.</strong> Un interesse, un match o un incontro non sono mai un sì automatico.</span></div></section>}
    {(tab === "matches" || (tab === "messages" && !chat)) && <section><span className="eyebrow">INTERESSE RECIPROCO</span><h1>{tab === "matches" ? "Le vostre intese." : "Parliamone."}</h1><p>Un match nasce soltanto quando entrambi esprimete interesse.</p>{!matches.length ? <div className="empty-state"><Icon name="heart" size={38} /><h3>I tuoi match arriveranno qui.</h3><p>Inizia da Scopri e dai tempo alle connessioni.</p><button className="outline-button" onClick={() => setTab("discover")}>Vai a Scopri</button></div> : <div className={tab === "matches" ? "match-grid" : "conversation-list"}>{matches.map(match => { const otherUid = match.members.find(id => id !== uid)!; const other = match.memberProfiles[otherUid]; return <button type="button" key={match.id} className={tab === "matches" ? "match-card" : "conversation-card"} onClick={() => { setChatId(match.id); setTab("messages"); }}><img src={photo(other)} alt="" referrerPolicy="no-referrer" /><span><strong>{other.name}, {other.age}</strong><small>{tab === "matches" ? other.city : "Apri conversazione"}</small></span><Icon name="message" size={20} /></button>; })}</div>}</section>}
    {tab === "messages" && chat && <Chat key={chat.id} match={chat} uid={uid} onClose={() => setChatId(null)} onSafety={target => { setSafety(target); setReason(""); }} />}
    {tab === "profile" && <section className="profile-view"><span className="eyebrow">IL TUO SPAZIO</span><h1>Come vuoi esserci.</h1><div className="my-profile-card"><img src={profile ? photo(profile) : "./favicon.svg"} alt="" referrerPolicy="no-referrer" /><h2>{profile?.name || "Account amministratore"}{profile ? `, ${profile.age}` : ""}</h2><p>{profile?.city || "Gestione della community"}</p><div className="intention-list">{profile?.intentions.map(i => <Pill key={i}>{i}</Pill>)}</div><button className="outline-button" onClick={() => setEdit(true)}>{profile ? "Modifica profilo" : "Crea profilo di incontri"}</button></div><div className="settings-group"><div className="setting-row"><span><strong>Visibilità del profilo</strong><small>{prefs.visible ? "Visibile agli utenti ammessi alla beta" : "Nascosto da Scopri"}</small></span><button className="text-button" disabled={busy || !profile} onClick={() => void run(async () => { await call("savePreferences", { ...prefs, visible: !prefs.visible }); setToast("Visibilità aggiornata"); })}>{prefs.visible ? "Nascondi" : "Mostra"}</button></div><button className="setting-row" onClick={() => setFilters(true)}><span><strong>Preferenze di scoperta</strong><small>Salvate nel tuo account</small></span><Icon name="chevron" size={20} /></button></div><div className="settings-group"><h3>Profili bloccati</h3>{myBlocks.length ? myBlocks.map(b => <div key={b.id} className="setting-row"><span className="monospace">{b.toUid}</span><button className="text-button" disabled={busy} onClick={() => void run(async () => { await call("blockProfile", { targetUid: b.toUid, blocked: false }); setToast("Profilo sbloccato"); })}>Sblocca</button></div>) : <p className="muted">{live.blocks ? "Nessun profilo bloccato." : "Elenco dei blocchi non disponibile."}</p>}</div><p className="muted">{account!.email} · email verificata</p><button className="outline-button" disabled={busy} onClick={() => void run(logout)}>Esci dall’account</button><BetaLinks /></section>}
    {tab === "admin" && admin && <AdminPanel ownUid={uid} />}
  </div><nav className={`bottom-nav${admin ? " bottom-nav--admin" : ""}`} aria-label="Navigazione principale">{nav.map(item => <button key={item.id} className={tab === item.id ? "is-active" : ""} aria-current={tab === item.id ? "page" : undefined} onClick={() => { setTab(item.id); if (item.id !== "messages") setChatId(null); }}><Icon name={item.icon} size={23} /><span>{item.label}</span></button>)}</nav></div>
    {filters && <Filters value={prefs} onClose={() => setFilters(false)} onSave={async preferences => { await call("savePreferences", preferences); setIndex(0); setToast("Preferenze salvate"); }} />}
    {edit && <Dialog title="Il tuo profilo" onClose={() => setEdit(false)}><ProfileForm account={account!} profile={profile} onDone={() => setEdit(false)} /></Dialog>}
    {matched && live.blocks && !blockedMatch && <Dialog title="L’intesa è reciproca!" onClose={() => setMatched(null)}><div className="real-match"><Icon name="heart" size={56} /><p>Vi interessate entrambi. Iniziate a conoscervi e parlate di ciò che desiderate e dei vostri limiti.</p><button className="primary-cta" onClick={() => { setChatId(matched); setMatched(null); setTab("messages"); }}>Scrivi un messaggio</button></div></Dialog>}
    {safety && <Dialog title={safety === "general" ? "Consenso prima di tutto" : "Gestisci questo profilo"} onClose={() => setSafety(null)}><div className="safety-points"><p>Un sì deve essere libero, esplicito e reversibile. Rispetta subito un no. Per il primo incontro scegli un luogo pubblico e condividi solo le informazioni necessarie.</p><p>Puoi bloccare o segnalare una persona da Scopri o dalla chat. Il blocco nasconde il profilo e la conversazione nelle schermate e impedisce di leggere o inviare i messaggi.</p></div>{safety !== "general" && <div className="real-form"><button className="outline-button" disabled={busy} onClick={() => void run(async () => { await call("blockProfile", { targetUid: safety, blocked: true }); setSafety(null); setChatId(null); setToast("Profilo bloccato. La chat è stata chiusa."); })}>Blocca profilo</button><label>Motivo della segnalazione<textarea rows={3} minLength={10} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} placeholder="Descrivi ciò che è successo" /></label><button className="outline-button danger-text" disabled={busy || reason.trim().length < 10} onClick={() => void run(async () => { await call("reportProfile", { targetUid: safety, reason }); setSafety(null); setToast("Segnalazione inviata all’amministratore"); })}>Invia segnalazione</button>{error && <p className="form-error" role="alert">{error}</p>}</div>}</Dialog>}
    {toast && <div className="toast" role="status"><Icon name="check" size={18} />{toast}</div>}
  </main>;
}
