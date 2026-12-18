import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { collection, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { doc as lookupDoc, getDoc as getLookupDoc } from "firebase/firestore/lite";
import { useSession } from "@/hooks/use-session";
import { useLiveData } from "@/hooks/use-live-data";
import { directionId, matchingConsentIsCurrent, pairId } from "@/lib/domain";
import { useAndroidBack } from "@/lib/native";
import { firebaseServices, usingEmulators } from "@/lib/firebase/client";
import { logout } from "@/lib/firebase/authentication";
import { call, errorMessage } from "@/lib/firebase/api";
import { GENDERS, INTENTIONS, type Message, type Preferences, type PublicProfile, type ReportCategory } from "@/lib/firebase/models";
import { AdminPanel } from "./AdminPanel";
import { BetaAvatar } from "./BetaAvatar";
import { BetaLinks } from "./BetaLinks";
import { Dialog } from "./Dialog";
import { ProfileForm } from "./ProfileForm";
import { PrivacySettings } from "./PrivacySettings";
import { Icon, Logo, Pill, type IconName } from "./ui";

type Tab = "discover" | "matches" | "messages" | "profile" | "admin";
type SafetyTarget = { kind: "general" } | { kind: "profile"; uid: string; matchId?: string } |
  { kind: "message"; uid: string; matchId: string; messageId: string };
type ReportReceipt = { caseReference: string; status: "open" | "resolved" | "dismissed"; alreadyReported: boolean };
type DiscoveryFilters = Omit<Preferences, "visible">;
const chatHistoryLimit = 100;
type InterestStatus = "checking" | "ready" | "sent" | "unavailable";
const interestLabel: Record<InterestStatus, string> = {
  checking: "Verifica dell’interesse…",
  ready: "Mi interessa",
  sent: "Interesse inviato",
  unavailable: "Interesse non disponibile",
};
const reportCategories: Record<ReportCategory, string> = {
  content: "Contenuti vietati",
  harassment: "Molestie o minacce",
  intimate: "Materiale intimo senza consenso",
  minor: "Persona minorenne o rischio per minori",
  scam: "Truffa o tentativo di frode",
  other: "Altro",
};

function useOutgoingInterest(uid: string, peerUid: string | undefined, hasMatch: boolean) {
  const [interest, setInterest] = useState<{ peerUid: string; status: InterestStatus }>();
  const status = interest?.peerUid === peerUid ? interest?.status : undefined;

  useEffect(() => {
    if (!peerUid || hasMatch) return;
    const { db } = firebaseServices();
    return onSnapshot(doc(db, "likes", directionId(uid, peerUid)), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.hasPendingWrites) return;
      setInterest({ peerUid, status: snapshot.metadata.fromCache ? "checking" : snapshot.exists() ? "sent" : "ready" });
    }, () => setInterest({ peerUid, status: "unavailable" }));
  }, [uid, peerUid, hasMatch]);

  useEffect(() => {
    if (!peerUid || hasMatch || status !== "sent") return;
    const { db } = firebaseServices();
    let active = true;
    let completing = false;
    const stop = onSnapshot(doc(db, "likes", directionId(peerUid, uid)), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites || !snapshot.exists() || completing) return;
      completing = true;
      // The first browser can finish the match if the second lost its connection after recording interest.
      void call("completeMatch", { targetUid: peerUid }).catch(() => {
        if (active) completing = false;
      });
    }, () => { /* Eligibility can change while the profile is open. */ });
    return () => { active = false; stop(); };
  }, [uid, peerUid, hasMatch, status]);

  return status ?? "checking";
}

function Chat({ matchId, otherUid, other, uid, checking, onClose, onSafety }: {
  matchId: string;
  otherUid: string;
  other: PublicProfile | undefined;
  uid: string;
  checking: boolean;
  onClose: () => void;
  onSafety: (target: SafetyTarget) => void;
}) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [readError, setReadError] = useState("");
  const [sendError, setSendError] = useState("");
  const pending = useRef<{ text: string; id: string } | null>(null);
  const sending = useRef(false);
  const messagesViewport = useRef<HTMLDivElement>(null);
  const nearEnd = useRef(true);
  const lastSentId = useRef<string | null>(null);

  useLayoutEffect(() => {
    const viewport = messagesViewport.current;
    if (!viewport || !messages?.length) return;
    const ownSendVisible = lastSentId.current !== null && messages.some(message => message.id === lastSentId.current);
    if (ownSendVisible) lastSentId.current = null;
    if (ownSendVisible || nearEnd.current) {
      viewport.scrollTop = viewport.scrollHeight;
      nearEnd.current = true;
    }
  }, [messages]);

  useEffect(() => {
    if (checking) {
      setMessages(null);
      setReadError("");
      return;
    }
    const messages = query(collection(firebaseServices().db, "matches", matchId, "messages"), orderBy("createdAt", "desc"), limit(chatHistoryLimit));
    return onSnapshot(messages, { includeMetadataChanges: true }, snapshot => {
      setMessages(snapshot.metadata.fromCache ? null : snapshot.docs.map(record => ({ ...record.data(), id: record.id } as Message)).reverse());
    }, error => {
      setMessages(null);
      setReadError(errorMessage(error));
    });
  }, [matchId, checking]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (checking || !text || !messages || sending.current) return;
    if (pending.current?.text !== text) pending.current = { text, id: crypto.randomUUID() };
    const { id } = pending.current;
    lastSentId.current = id;
    sending.current = true;
    setBusy(true);
    setSendError("");
    try {
      await call("sendMessage", { matchId, text, messageId: id });
      pending.current = null;
      setDraft("");
    } catch (error) {
      setSendError(errorMessage(error));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <div className="chat-view connected-chat-view">
    <header className="chat-person">
      <button type="button" className="icon-button back-button" aria-label="Torna ai messaggi" onClick={onClose}><Icon name="chevron" /></button>
      <BetaAvatar avatarId={other?.avatarId} name={other?.name} />
      <span><h1 className="chat-title">{other?.name || "Conversazione"}</h1><small>Intesa reciproca</small></span>
      <button type="button" className="icon-button" aria-label="Gestisci il match" onClick={() => onSafety({ kind: "profile", uid: otherUid, matchId })}><Icon name="shield" /></button>
    </header>
    <div className="consent-banner"><Icon name="shield" size={18} /><span>Un match non implica consenso. Parlate dei vostri limiti.</span></div>
    <div className="chat-messages" ref={messagesViewport} role="log" aria-label="Messaggi della chat" tabIndex={0} onScroll={event => {
      const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
      nearEnd.current = scrollHeight - scrollTop - clientHeight < 48;
    }}>
      {(checking || (!messages && !readError)) && <p className="muted" role="status">Caricamento dei messaggi…</p>}
      {!checking && messages?.length === 0 && <p className="muted">Inizia con un saluto, senza pressioni.</p>}
      {!checking && messages?.length === chatHistoryLimit && <p className="muted">Sono visibili gli ultimi {chatHistoryLimit} messaggi.</p>}
      {!checking && messages?.map(message => <div key={message.id} className={`message-bubble${message.senderUid === uid ? " message-bubble--me" : ""}`}>
        <p>{message.hiddenAt ? "Messaggio rimosso dalla moderazione." : message.text}</p>
        <div className="beta-message-meta">
          <time>{message.createdAt?.toDate().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) || ""}</time>
          {!message.hiddenAt && message.senderUid !== uid && <button type="button" className="text-button" onClick={() => onSafety({ kind: "message", uid: otherUid, matchId, messageId: message.id })}>Segnala messaggio</button>}
        </div>
      </div>)}
    </div>
    {(readError || sendError) && <p className="form-error" role="alert">{readError || sendError}</p>}
    <form className="message-form" onSubmit={send}>
      <input aria-label="Il tuo messaggio" maxLength={2000} disabled={checking || busy || !messages} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Scrivi un messaggio" />
      <button type="submit" className="send-button" disabled={checking || busy || !messages || !draft.trim()} aria-label="Invia messaggio"><Icon name="send" size={20} /></button>
    </form>
    <small className="muted">Testo semplice. Puoi segnalare un singolo messaggio alla moderazione.</small>
  </div>;
}

function SafetyDialog({ target, onClose, onChange }: { target: SafetyTarget; onClose: () => void; onChange: (notice: string, closeChat?: boolean) => void }) {
  const [category, setCategory] = useState("");
  const [reason, setReason] = useState("");
  const [confirmClose, setConfirmClose] = useState(false);
  const [receipt, setReceipt] = useState<ReportReceipt | null>(null);
  const [blockStatus, setBlockStatus] = useState<"done" | "retry" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>, notice: string, closeChat = false) {
    setBusy(true);
    setError("");
    try {
      await action();
      onChange(notice, closeChat);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  if (target.kind === "general") return <Dialog title="Centro sicurezza" onClose={onClose}>
    <div className="safety-points">
      <p>Un sì deve essere libero, esplicito e reversibile. Rispetta subito un no. Per il primo incontro scegli un luogo pubblico e condividi solo le informazioni necessarie.</p>
      <p>Puoi bloccare o segnalare una persona da Scopri o dalla chat. Il blocco impedisce a entrambi di accedere alla chat e al profilo dell’altro nell’app.</p>
      <p>L’età è dichiarata da ciascuna persona. L’email verificata conferma l’accesso alla casella email.</p>
    </div>
    <BetaLinks />
  </Dialog>;

  async function blockProfile(uid: string) {
    await call("blockProfile", { targetUid: uid, blocked: true });
  }

  async function blockAfterReceipt(uid: string) {
    try {
      await blockProfile(uid);
      setBlockStatus("done");
    } catch {
      setBlockStatus("retry");
      setError("Il blocco non è riuscito. Puoi riprovare qui.");
    }
  }

  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (target.kind === "general") return;
    const blockAfterReport = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("name") === "report-and-block";
    const input = { targetUid: target.uid, category, reason };
    setBusy(true);
    setError("");
    try {
      const result = target.kind === "message"
        ? await call<ReportReceipt>("reportMessage", { ...input, matchId: target.matchId, messageId: target.messageId })
        : await call<ReportReceipt>("reportProfile", input);
      setReceipt(result);
      if (blockAfterReport) await blockAfterReceipt(target.uid);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={target.kind === "message" ? "Segnala il messaggio" : "Gestisci il profilo"} onClose={onClose}>
    {target.kind === "profile" && !receipt && <div className="real-form">
      <button className="outline-button" type="button" disabled={busy} onClick={() => void run(
        () => blockProfile(target.uid),
        "Profilo bloccato.", true
      )}>Blocca profilo</button>
      {target.matchId && (confirmClose ? <>
        <p>Vuoi chiudere il match e interrompere la conversazione?</p>
        <button className="outline-button danger-text" type="button" disabled={busy} onClick={() => void run(
          async () => { await call("closeMatch", { matchId: target.matchId }); },
          "Match chiuso.", true
        )}>Conferma chiusura del match</button>
        <button className="text-button" type="button" disabled={busy} onClick={() => setConfirmClose(false)}>Annulla</button>
      </> : <button className="outline-button" type="button" disabled={busy} onClick={() => setConfirmClose(true)}>Chiudi match</button>)}
    </div>}
    {receipt ? <div className="real-form beta-report-form">
      <p className="form-notice" role="status">{receipt.alreadyReported
        ? receipt.status === "open" ? "Segnalazione già ricevuta, in attesa di esame." : "Segnalazione già esaminata."
        : "Segnalazione inviata alla moderazione."}</p>
      <label>Riferimento della segnalazione<input readOnly autoFocus value={receipt.caseReference} onFocus={event => event.currentTarget.select()} /></label>
      <p>Conserva questo riferimento per chiedere aggiornamenti o un riesame tramite Assistenza.</p>
      <BetaLinks />
      {blockStatus === "done" && <p className="form-notice" role="status">Profilo bloccato.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {blockStatus === "retry" && <button type="button" className="outline-button" disabled={busy} onClick={async () => {
        setBusy(true);
        setError("");
        await blockAfterReceipt(target.uid);
        setBusy(false);
      }}>Riprova il blocco</button>}
      <button type="button" className="outline-button" disabled={busy} onClick={() => onChange(
        receipt.alreadyReported ? "Segnalazione già ricevuta." : "Segnalazione registrata.", blockStatus === "done",
      )}>Chiudi ricevuta</button>
    </div> : <form className="real-form beta-report-form" onSubmit={report}>
      {target.kind === "message" && <p>La moderazione potrà leggere il messaggio selezionato e il motivo della segnalazione.</p>}
      <label>Categoria della segnalazione<select required value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">Scegli una categoria</option>
        {Object.entries(reportCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Motivo della segnalazione (facoltativo)<textarea rows={3} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Descrivi ciò che è successo" /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="outline-button" type="submit" disabled={busy || !category}>Invia segnalazione</button>
      {target.kind === "message" && <button className="outline-button" type="submit" name="report-and-block" disabled={busy || !category}>Segnala e blocca</button>}
    </form>}
  </Dialog>;
}

function Filters({ value, onSave, onClose }: { value: DiscoveryFilters; onSave: (value: DiscoveryFilters) => Promise<void>; onClose: () => void }) {
  const [draft, setDraft] = useState(value); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); try { await onSave(draft); onClose(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } }
  return <Dialog title="Le tue preferenze" onClose={onClose}><form className="real-form" onSubmit={submit}><div className="form-two-columns"><label>Età minima<input type="number" min={18} max={draft.ageMax} required value={draft.ageMin} onChange={e => setDraft(old => ({ ...old, ageMin: Number(e.target.value) }))} /></label><label>Età massima<input type="number" min={draft.ageMin} max={99} required value={draft.ageMax} onChange={e => setDraft(old => ({ ...old, ageMax: Number(e.target.value) }))} /></label></div><label>Genere<select value={draft.gender} onChange={e => setDraft(old => ({ ...old, gender: e.target.value }))}><option>Tutti</option>{GENDERS.map(g => <option key={g}>{g}</option>)}</select></label><label>Città<input maxLength={80} value={draft.city} onChange={e => setDraft(old => ({ ...old, city: e.target.value }))} placeholder="Tutte le città" /></label><fieldset><legend>Almeno un’intenzione in comune</legend><div className="intention-list">{INTENTIONS.map(item => <Pill key={item} active={draft.intentions.includes(item)} onClick={() => setDraft(old => ({ ...old, intentions: old.intentions.includes(item) ? old.intentions.filter(i => i !== item) : [...old.intentions, item] }))}>{item}</Pill>)}</div><small>Lascia tutte deselezionate per includere ogni intenzione.</small></fieldset>{error && <p className="form-error" role="alert">{error}</p>}<button className="primary-cta" disabled={busy}>{busy ? "Salvataggio…" : "Salva preferenze"}</button></form></Dialog>;
}

export function DatingApp() {
  const { user, account, profile, adminClaim, refresh } = useSession();
  const uid = user!.uid;
  const admin = account!.role === "admin" && adminClaim;
  const matching = account!.status === "active" && account!.profileComplete && matchingConsentIsCurrent(account!);
  const live = useLiveData(uid, matching);
  const prefs = account!.preferences;
  const [tab, setTab] = useState<Tab>(admin ? "admin" : "discover");
  const [index, setIndex] = useState(0);
  const [filters, setFilters] = useState(false);
  const [edit, setEdit] = useState(false);
  const [safety, setSafety] = useState<SafetyTarget | null>(null);
  const [chatId, setChatId] = useState<string | null>(null);
  const [matched, setMatched] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const myBlocks = live.blocks?.filter(block => block.fromUid === uid) ?? [];
  const city = prefs.city.trim().toLocaleLowerCase();
  const discovered = live.profiles.filter(person =>
    (savedOnly ? live.saved.includes(person.uid) : !live.passes.includes(person.uid)) &&
    person.age >= prefs.ageMin && person.age <= prefs.ageMax &&
    (prefs.gender === "Tutti" || person.gender === prefs.gender) &&
    (!city || person.city.toLocaleLowerCase() === city) &&
    (!prefs.intentions.length || person.intentions.some(intent => prefs.intentions.includes(intent)))
  );
  const current = discovered[index % Math.max(discovered.length, 1)];
  const currentMatch = current && live.matches.find(match => match.id === pairId(uid, current.uid));
  const interest = useOutgoingInterest(uid, tab === "discover" && prefs.visible ? current?.uid : undefined, Boolean(currentMatch));
  const canOpenCurrentChat = currentMatch?.status === "active" && currentMatch.availability === "available";
  const currentMatchLabel = currentMatch?.status === "closed" ? "Match chiuso"
    : canOpenCurrentChat ? "Apri chat" : "Conversazione non disponibile";
  const matches = live.matches.filter(match => match.status === "active");
  const chat = matches.find(match => match.id === chatId && match.availability !== "unavailable");
  const peerUid = chat?.members.find(member => member !== uid);
  const peer = live.profiles.find(person => person.uid === peerUid);
  const blockedChat = chatId && chatId.split("~").some(id => live.blocked.has(id));
  const blockedMatch = matched && matched.split("~").some(id => live.blocked.has(id));
  const activeTab = (tab === "admin" ? !admin : !matching) ? "profile" : tab;

  useEffect(() => {
    if (live.accessRejected) void refresh().catch(failure => setError(errorMessage(failure)));
  }, [live.accessRejected, refresh]);

  useEffect(() => {
    if (blockedChat) setChatId(null);
    if (blockedMatch) setMatched(null);
  }, [blockedChat, blockedMatch]);

  useAndroidBack(() => {
    if (matched) { setMatched(null); return true; }
    if (safety) { setSafety(null); return true; }
    if (filters) { setFilters(false); return true; }
    if (edit) { setEdit(false); return true; }
    if (chatId) { setChatId(null); return true; }
    if (matching && activeTab !== "discover") { setTab("discover"); return true; }
    return false;
  });

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); } catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); }
  }

  async function openConversation(id: string) {
    try {
      const { lookupDb } = firebaseServices();
      const match = await getLookupDoc(lookupDoc(lookupDb, "matches", id));
      if (match.get("status") === "active") {
        setChatId(id);
        setTab("messages");
        return;
      }
    } catch (failure) {
      if ((failure as { code?: string }).code !== "permission-denied") throw failure;
    }
    live.refreshProfiles();
    setToast("Conversazione non disponibile.");
  }

  async function interested(person: PublicProfile) {
    const result = await call<{ matched: boolean; matchId: string | null; closed?: boolean }>("likeProfile", { targetUid: person.uid });
    if (result.matched && result.matchId) {
      setMatched(result.matchId);
    } else {
      setToast(result.closed ? "Questa intesa è già stata chiusa." : "Interesse inviato. Il match nasce se anche l’altra persona ricambia.");
      setIndex(previous => previous + 1);
    }
  }

  const nav: { id: Tab; label: string; icon: IconName }[] = [];
  if (matching) nav.push({ id: "discover", label: "Scopri", icon: "compass" }, { id: "matches", label: "Match", icon: "heart" }, { id: "messages", label: "Chat", icon: "message" });
  nav.push({ id: "profile", label: "Profilo", icon: "profile" });
  if (admin) nav.push({ id: "admin", label: "Admin", icon: "shield" });

  return <main className="site real-site">
    <div className="ambient ambient--one" />
    <div className="ambient ambient--two" />
    <aside className="desktop-note"><Logo /><p>Intenzioni chiare.<br />Intesa reciproca.</p><small>Consenso, rispetto e libertà di cambiare idea.</small></aside>
    <div className="app-shell">
      <header className="app-header">
        <Logo compact />
        <div className="header-actions">
          <span className="live-indicator">{usingEmulators ? "Test locale" : "Beta privata"}</span>
          <button type="button" className="icon-button" aria-label="Apri il centro sicurezza" onClick={() => setSafety({ kind: "general" })}><Icon name="shield" /></button>
        </div>
      </header>
      <div className="screen-scroll">
        {(error || live.error) && <p className="form-error" role="alert">{error || live.error}</p>}

        {activeTab === "discover" && <section className="discover-view">
          <div className="section-heading">
            <h1>Scopri chi ti va.</h1>
            <button type="button" className="icon-button" aria-label="Modifica filtri" onClick={() => setFilters(true)}><Icon name="filter" /></button>
          </div>
          <div className="discover-controls">
            <Pill active={!savedOnly} onClick={() => { setSavedOnly(false); setIndex(0); }}>Per te</Pill>
            <Pill active={savedOnly} onClick={() => { setSavedOnly(true); setIndex(0); }}>Salvati</Pill>
            <span className="muted">{prefs.ageMin}–{prefs.ageMax} anni</span>
          </div>
          {!prefs.visible && <p className="source-banner">Il tuo profilo è nascosto. Rendilo visibile dal Profilo per inviare interessi.</p>}
          {current ? <>
            <article className="profile-card beta-profile-card">
              <BetaAvatar avatarId={current.avatarId} name={current.name} className="beta-profile-avatar" />
              <div className="profile-card__shade" />
              <button type="button" className="profile-more icon-button" aria-label="Blocca o segnala il profilo" onClick={() => setSafety({ kind: "profile", uid: current.uid })}><Icon name="more" /></button>
              <div className="profile-card__content">
                <span className="profile-location"><Icon name="location" size={15} />{current.city}</span>
                <h2>{current.name}<span>, {current.age}</span></h2>
                <p>{current.bio || "Meglio conoscersi, con rispetto."}</p>
                <div className="intention-list">{current.intentions.map(intent => <Pill key={intent}>{intent}</Pill>)}</div>
              </div>
            </article>
            <div className="secondary-actions">
              <button disabled={busy} onClick={() => void run(async () => { await call("passProfile", { targetUid: current.uid }); setIndex(0); })}><Icon name="close" />Passa</button>
              <button disabled={busy} onClick={() => void run(async () => {
                const saved = !live.saved.includes(current.uid);
                await call("setSaved", { targetUid: current.uid, saved });
                setToast(saved ? "Profilo salvato" : "Profilo rimosso dai salvati");
              })}><Icon name="bookmark" />{live.saved.includes(current.uid) ? "Salvato" : "Salva"}</button>
            </div>
            {currentMatch ? <button className="primary-cta" disabled={busy || !canOpenCurrentChat} onClick={() => void run(() => openConversation(currentMatch.id))}>
              <Icon name="message" />{currentMatchLabel}
            </button> : <button className="primary-cta" disabled={busy || !prefs.visible || !profile || interest !== "ready"} onClick={() => void run(() => interested(current))}>
              <Icon name="heart" />{busy ? "Attendi…" : interestLabel[prefs.visible ? interest : "ready"]}<Icon name="spark" size={18} />
            </button>}
          </> : <div className="empty-state">
            <Icon name="compass" size={40} />
            <h3>{live.loading ? "Caricamento profili…" : "Nessun profilo da mostrare"}</h3>
            {!live.loading && <button className="outline-button" onClick={() => setFilters(true)}>Modifica filtri</button>}
            {live.passes.length > 0 && <button className="text-button" disabled={busy} onClick={() => void run(async () => { await call("resetPasses"); setIndex(0); })}>Rivedi i profili passati</button>}
          </div>}
          {!live.loading && <button className="text-button" onClick={live.refreshProfiles}>Aggiorna profili</button>}
          <div className="consent-banner"><Icon name="shield" size={20} /><span><strong>Prima viene il consenso.</strong> Un interesse, un match o un incontro non sono mai un sì automatico.</span></div>
        </section>}

        {(activeTab === "matches" || (activeTab === "messages" && !chat)) && <section>
          <h1>{activeTab === "matches" ? "Le vostre intese" : "Chat"}</h1>
          {!matches.length ? <div className="empty-state">
            <Icon name="heart" size={38} />
            <h3>{live.matchesLoading ? "Caricamento match…" : "Nessun match attivo"}</h3>
            {!live.matchesLoading && <button className="outline-button" onClick={() => setTab("discover")}>Vai a Scopri</button>}
          </div> : <div className={activeTab === "matches" ? "match-grid" : "conversation-list"}>
            {matches.map(match => {
              const otherUid = match.members.find(member => member !== uid);
              const other = live.profiles.find(person => person.uid === otherUid);
              return <button type="button" key={match.id} disabled={busy || match.availability !== "available"} className={activeTab === "matches" ? "match-card" : "conversation-card"} onClick={() => void run(() => openConversation(match.id))}>
                <BetaAvatar avatarId={other?.avatarId} name={other?.name} />
                <span className="beta-match-summary"><strong>{other ? `${other.name}, ${other.age}` : "Match"}</strong><small>{match.availability === "checking" ? "Verifica conversazione…" : match.availability === "unavailable" ? "Conversazione non disponibile" : activeTab === "matches" && other ? other.city : "Apri conversazione"}</small></span>
                <Icon name="message" size={20} />
              </button>;
            })}
          </div>}
        </section>}

        {activeTab === "messages" && chat && peerUid && <Chat key={chat.id} matchId={chat.id} otherUid={peerUid} other={peer} uid={uid} checking={chat.availability === "checking"} onClose={() => setChatId(null)} onSafety={setSafety} />}

        {activeTab === "profile" && <section className="profile-view">
          <h1>Profilo</h1>
          <div className="my-profile-card">
            <BetaAvatar avatarId={profile?.avatarId} name={profile?.name} />
            <h2>{profile ? `${profile.name}, ${profile.age}` : "Account amministratore"}</h2>
            <p>{profile?.city || "Gestione della community"}</p>
            <div className="intention-list">{profile?.intentions.map(intent => <Pill key={intent}>{intent}</Pill>)}</div>
            <button className="outline-button" onClick={() => setEdit(true)}>{profile ? "Modifica profilo" : "Crea profilo di incontri"}</button>
          </div>
          {matching && <>
            <div className="settings-group">
              <div className="setting-row">
                <span><strong>Visibilità del profilo</strong><small>{prefs.visible ? "Visibile agli utenti ammessi alla beta" : "Nascosto da Scopri"}</small></span>
                <button className="text-button" disabled={busy || !profile} onClick={() => void run(async () => {
                  await call("setProfileVisibility", { visible: !prefs.visible });
                  setToast("Visibilità aggiornata");
                })}>{prefs.visible ? "Nascondi" : "Mostra"}</button>
              </div>
              <button className="setting-row" onClick={() => setFilters(true)}><span><strong>Preferenze di scoperta</strong><small>Salvate nel tuo account</small></span><Icon name="chevron" size={20} /></button>
            </div>
            <div className="settings-group">
              <h3>Profili bloccati</h3>
              {myBlocks.length ? myBlocks.map(block => <div key={block.id} className="setting-row">
                <span>Profilo …{block.toUid.slice(-6)}</span>
                <button className="text-button" disabled={busy} onClick={() => void run(async () => {
                  await call("blockProfile", { targetUid: block.toUid, blocked: false });
                  setToast("Profilo sbloccato");
                })}>Sblocca</button>
              </div>) : <p className="muted">{live.blocks ? "Nessun profilo bloccato." : "Elenco dei blocchi non disponibile."}</p>}
            </div>
          </>}
          <p className="muted">{account!.email} · email verificata</p>
          <PrivacySettings uid={uid} hasMatchingConsent={matching} />
          <button className="outline-button" disabled={busy} onClick={() => void run(logout)}>Esci dall’account</button>
          <BetaLinks />
        </section>}

        {activeTab === "admin" && admin && <AdminPanel ownUid={uid} />}
      </div>
      <nav className="bottom-nav" aria-label="Navigazione principale" style={{ gridTemplateColumns: `repeat(${nav.length}, 1fr)` }}>
        {nav.map(item => <button key={item.id} className={activeTab === item.id ? "is-active" : ""} aria-current={activeTab === item.id ? "page" : undefined} onClick={() => {
          setTab(item.id);
          if (item.id !== "messages") setChatId(null);
        }}><Icon name={item.icon} size={23} /><span>{item.label}</span></button>)}
      </nav>
    </div>

    {matching && filters && <Filters value={{ ageMin: prefs.ageMin, ageMax: prefs.ageMax, gender: prefs.gender, city: prefs.city, intentions: prefs.intentions }} onClose={() => setFilters(false)} onSave={async filters => {
      await call("saveFilters", filters);
      setIndex(0);
      setToast("Preferenze salvate");
    }} />}
    {edit && <Dialog title="Il tuo profilo" onClose={() => setEdit(false)}><ProfileForm account={account!} profile={profile} onDone={() => setEdit(false)} /></Dialog>}
    {matching && matched && live.blocks && !blockedMatch && <Dialog title="L’intesa è reciproca!" onClose={() => setMatched(null)}>
      <div className="real-match">
        <Icon name="heart" size={56} />
        <p>Vi interessate entrambi. Parlate di ciò che desiderate e dei vostri limiti.</p>
        <button className="primary-cta" disabled={busy} onClick={() => {
          setMatched(null);
          void run(() => openConversation(matched));
        }}>Scrivi un messaggio</button>
      </div>
    </Dialog>}
    {safety && (safety.kind === "general" || matching) && <SafetyDialog target={safety} onClose={() => setSafety(null)} onChange={(notice, closeChat) => {
      setSafety(null);
      if (closeChat) setChatId(null);
      setToast(notice);
    }} />}
    {toast && <div className="toast" role="status"><Icon name="check" size={18} />{toast}</div>}
  </main>;
}
