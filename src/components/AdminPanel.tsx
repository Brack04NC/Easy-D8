import { useEffect, useState, type FormEvent } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { firebaseServices } from "@/lib/firebase/client";
import { call, errorMessage } from "@/lib/firebase/api";
import type { AdminDetail, AdminUser } from "@/lib/firebase/models";
import { Dialog } from "./Dialog";
import { Icon } from "./ui";
const statusName: Record<string, string> = { active: "Attivo", pending: "Da completare", blocked: "Bloccato", deleting: "In eliminazione" };
export function AdminPanel({ ownUid }: { ownUid: string }) {
  const [users, setUsers] = useState<AdminUser[]>([]); const [cursor, setCursor] = useState<string | null>(null);
  const [email, setEmail] = useState(""); const [localSearch, setLocalSearch] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [detail, setDetail] = useState<AdminDetail | null>(null);
  const [action, setAction] = useState<"block" | "unblock" | "delete" | null>(null);
  const [reason, setReason] = useState(""); const [confirmation, setConfirmation] = useState("");
  async function load(append = false, byEmail = "") {
    setBusy(true); setError("");
    try {
      const result = await call<{ users: AdminUser[]; nextCursor: string | null }>("adminListUsers", byEmail ? { email: byEmail } : append && cursor ? { cursor } : {});
      setUsers(old => append ? [...old, ...result.users] : result.users); setCursor(result.nextCursor);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!detail) return;
    return onSnapshot(doc(firebaseServices().db, "deletionJobs", detail.uid), snapshot => {
      if (!snapshot.exists()) return;
      setDetail(old => old ? { ...old, deletion: snapshot.data() as AdminDetail["deletion"] } : null);
    }, e => setError(errorMessage(e)));
  }, [detail?.uid]);
  async function inspect(id: string) {
    setBusy(true); setError(""); setAction(null); setNotice("");
    try { setDetail(await call<AdminDetail>("adminGetUser", { targetUid: id })); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  async function moderate(event: FormEvent) {
    event.preventDefault(); if (!detail || !action) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (action === "delete") await call("adminRequestDeletion", { targetUid: detail.uid, reason, confirmation });
      else await call("adminSetStatus", { targetUid: detail.uid, blocked: action === "block", reason });
      setDetail(await call<AdminDetail>("adminGetUser", { targetUid: detail.uid }));
      setNotice(action === "delete" ? "Richiesta registrata. Il profilo è bloccato; la rimozione definitiva sarà completata dal gestore." : action === "block" ? "Account bloccato." : "Account sbloccato.");
      setAction(null); setReason(""); setConfirmation(""); await load();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  const shown = users.filter(user => `${user.account?.email || ""} ${user.profile?.name || ""} ${user.uid}`.toLocaleLowerCase().includes(localSearch.toLocaleLowerCase()));
  return <section className="admin-panel">
    <span className="eyebrow">AREA AMMINISTRATORE</span><h1>La tua community.</h1><p>Esamina tutti i profili dell’app e consulta le segnalazioni. Il blocco interrompe l’accesso alla community; l’accesso Firebase resta gestibile dalla console.</p>
    <form className="admin-search real-form" onSubmit={e => { e.preventDefault(); void load(false, email.trim()); }}><label>Cerca un utente per email esatta<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="utente@esempio.it" required /></label><button className="outline-button" disabled={busy}><Icon name="search" size={18} />Cerca</button></form>
    <div className="admin-toolbar"><button className="text-button" disabled={busy} onClick={() => { setEmail(""); void load(); }}>Tutti gli utenti · aggiorna</button><span>{users.length} caricati</span></div>
    <label className="real-form admin-local-filter">Filtra i risultati caricati<input type="search" value={localSearch} onChange={e => setLocalSearch(e.target.value)} placeholder="Nome, email o UID" /></label>
    {!detail && error && <p className="form-error" role="alert">{error}</p>}
    <div className="admin-users">{shown.map(user => <button key={user.uid} type="button" className="admin-user-card" disabled={busy} onClick={() => void inspect(user.uid)}>
      <img src={user.profile?.imageUrl || "./favicon.svg"} alt="" referrerPolicy="no-referrer" /><span><strong>{user.profile?.name || "Profilo non completato"}{user.profile ? `, ${user.profile.age}` : ""}</strong><small>{user.account?.email || "Email non disponibile"}</small><span className={`status-chip status-chip--${user.account?.status}`}>{statusName[user.account?.status || ""] || "Eliminato"}</span>{user.account?.role === "admin" && <span className="status-chip">Admin</span>}</span><Icon name="chevron" size={20} />
    </button>)}</div>
    {!users.length && !busy && <div className="empty-state"><Icon name="users" /><h3>Nessun utente trovato</h3><p>Cambia la ricerca o torna all’elenco completo.</p></div>}
    {cursor && <button className="outline-button" disabled={busy} onClick={() => void load(true)}>Carica altri 25 utenti</button>}{busy && <p role="status" className="muted">Caricamento…</p>}
    {detail && <Dialog title="Esamina utente" onClose={() => { if (!busy) { setDetail(null); setAction(null); setError(""); } }}>
      <div className="admin-detail">
        <div className="admin-detail-heading"><img src={detail.profile?.imageUrl || "./favicon.svg"} alt="" referrerPolicy="no-referrer" /><div><h3>{detail.profile?.name || "Profilo non completato"}</h3><span className="status-chip">{statusName[detail.account?.status || ""] || "Eliminato"}</span></div></div>
        <dl><dt>UID</dt><dd className="monospace">{detail.uid}</dd><dt>Email</dt><dd>{detail.authentication?.email || detail.account?.email || "—"}</dd><dt>Email verificata</dt><dd>{detail.account?.emailVerified ? "Sì" : "No"}</dd><dt>Accesso alla community</dt><dd>{detail.account?.status === "active" ? "Abilitato" : "Limitato"}</dd><dt>Ruolo</dt><dd>{detail.account?.role || "—"}</dd><dt>Nascita · privata</dt><dd>{detail.account?.birthDate || "—"}</dd><dt>Città</dt><dd>{detail.profile?.city || "—"}</dd><dt>Genere</dt><dd>{detail.profile?.gender || "—"}</dd><dt>Intenzioni</dt><dd>{detail.profile?.intentions.join(" · ") || "—"}</dd><dt>Bio</dt><dd>{detail.profile?.bio || "—"}</dd><dt>Ultima moderazione</dt><dd>{detail.account?.moderationReason || "—"}</dd></dl>
        <h3>Segnalazioni ricevute {detail.reports.length === 50 ? "(ultime 50 disponibili)" : `(${detail.reports.length})`}</h3>
        {detail.reports.length ? detail.reports.map(report => <article className="admin-report" key={report.id}><p>{report.reason}</p><small>{report.createdAt} · {report.status}</small><small>Da UID: {report.fromUid}</small></article>) : <p className="muted">Nessuna segnalazione.</p>}
        {detail.deletion && <p className="form-notice" role="status">Eliminazione: {detail.deletion.status === "complete" ? "completata" : detail.deletion.status === "error" ? "da ritentare" : detail.deletion.status === "queued" ? "in attesa del gestore" : "in corso"}{detail.deletion.error ? ` · ${detail.deletion.error}` : ""}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-notice" role="status">{notice}</p>}
        {detail.uid !== ownUid && detail.account?.role !== "admin" && detail.account && (!detail.deletion || detail.deletion.status === "error") && <>
          {!action && <div className="admin-actions">{detail.account.status !== "deleting" && <button className="outline-button" disabled={busy} onClick={() => { setAction(detail.account?.status === "blocked" ? "unblock" : "block"); setReason(""); }}>{detail.account.status === "blocked" ? "Sblocca account" : "Blocca account"}</button>}<button className="outline-button danger-text" disabled={busy} onClick={() => { setAction("delete"); setReason(""); setConfirmation(""); }}>{detail.deletion?.status === "error" ? "Ritenta eliminazione" : "Elimina account e dati"}</button></div>}
          {action && <form className="real-form moderation-form" onSubmit={moderate}><h3>{action === "delete" ? "Conferma eliminazione" : action === "block" ? "Blocca questo account" : "Sblocca questo account"}</h3><label>Motivo<textarea required minLength={5} maxLength={500} rows={3} value={reason} onChange={e => setReason(e.target.value)} /></label>{action === "delete" && <><p>Il profilo verrà nascosto e bloccato subito. Il gestore dovrà eseguire lo strumento locale per rimuovere definitivamente account, profilo e dati collegati. La rimozione non si può annullare.</p><label>Scrivi l’UID per confermare<input autoComplete="off" value={confirmation} onChange={e => setConfirmation(e.target.value)} required /></label></>}<button className="primary-cta" disabled={busy || reason.trim().length < 5 || (action === "delete" && confirmation !== detail.uid)}>{busy ? "Operazione…" : "Conferma"}</button><button type="button" className="text-button" disabled={busy} onClick={() => setAction(null)}>Annulla</button></form>}
        </>}
        {(detail.uid === ownUid || detail.account?.role === "admin") && <p className="muted">I ruoli e gli account amministratore si gestiscono con lo strumento locale fidato.</p>}
      </div>
    </Dialog>}
  </section>;
}
