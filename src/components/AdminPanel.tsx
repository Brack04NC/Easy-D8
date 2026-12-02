import { useEffect, useState, type FormEvent } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { firebaseServices } from "@/lib/firebase/client";
import { call, errorMessage } from "@/lib/firebase/api";
import type { AdminDetail, AdminUser, ReportCategory } from "@/lib/firebase/models";
import { BetaAvatar } from "./BetaAvatar";
import { Dialog } from "./Dialog";
import { Icon } from "./ui";
const statusName: Record<string, string> = { active: "Attivo", pending: "Da completare", blocked: "Bloccato", deleting: "In eliminazione" };
const categoryName: Record<ReportCategory, string> = {
  content: "Contenuto inappropriato",
  harassment: "Molestie",
  intimate: "Materiale intimo",
  minor: "Possibile minore",
  scam: "Truffa",
  other: "Altro",
};
const reviewStatus = { open: "Da esaminare", resolved: "Risolta", dismissed: "Archiviata" };
type Report = AdminDetail["reports"][number];
type Decision = "resolved" | "dismissed";
type ReportedMessage = { text: string; hiddenAt?: string | null };
type ReportCursor = { id: string; seconds: number; nanoseconds: number };
type ReportPage = { reports: Report[]; nextCursor: ReportCursor | null };
function reportCategory(report: Report) {
  return (report.category && categoryName[report.category]) || "Categoria non indicata";
}

function ReportCard({ report, onReview }: { report: Report; onReview: (status: Decision, resolution: string, hideMessage: boolean) => void }) {
  const [message, setMessage] = useState<ReportedMessage | null>();
  const [messageVisible, setMessageVisible] = useState(false);
  const [decision, setDecision] = useState<Decision>("resolved");
  const [resolution, setResolution] = useState("");
  const [hideMessage, setHideMessage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canReadMessage = report.status === "open" && Boolean(report.matchId && report.messageId);
  const canHideMessage = canReadMessage && decision === "resolved" && message !== null && !message?.hiddenAt;

  async function readMessage() {
    setBusy(true);
    setError("");
    try {
      const result = await call<{ message: ReportedMessage | null }>("adminReadReportMessage", { reportId: report.id });
      setMessage(result.message);
      setMessageVisible(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function review(event: FormEvent) {
    event.preventDefault();
    const outcome = resolution.trim();
    if (busy || outcome.length < 5) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { hideMessage: hide } = await call<{ hideMessage: boolean }>("adminResolveReport", {
        reportId: report.id, status: decision, resolution: outcome, hideMessage: canHideMessage && hideMessage,
      });
      setMessage(undefined);
      setMessageVisible(false);
      onReview(decision, outcome, hide);
      setNotice(hide ? "Segnalazione risolta e messaggio oscurato." : decision === "resolved" ? "Segnalazione risolta." : "Segnalazione archiviata.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return <article className="admin-report">
    <p><strong>{reportCategory(report)}</strong></p>
    <p>{report.reason}</p>
    <small>{reviewStatus[report.status] ?? report.status}{report.createdAt ? ` · ${report.createdAt}` : ""}</small>
    {report.caseReference && <small>Riferimento <code>{report.caseReference}</code></small>}
    <small>Da UID: {report.fromUid}</small>
    {report.resolution && <p>Esito: {report.resolution}</p>}
    {report.hideMessage && <small>Messaggio oscurato</small>}
    {canReadMessage && <button type="button" className="text-button" disabled={busy} onClick={() => {
      if (messageVisible) {
        setMessage(undefined);
        setMessageVisible(false);
      } else {
        void readMessage();
      }
    }}>{messageVisible ? "Chiudi anteprima" : "Consulta messaggio segnalato"}</button>}
    {canReadMessage && messageVisible && (message?.hiddenAt
      ? <p className="muted" role="status">Il messaggio è stato oscurato.</p>
      : message ? <blockquote className="message-bubble">{message.text}</blockquote> : <p className="muted" role="status">Il messaggio non è più disponibile.</p>)}
    {report.status === "open" && <form className="real-form moderation-form" onSubmit={review}>
      <label>Decisione
        <select value={decision} disabled={busy} onChange={event => {
          setDecision(event.target.value === "dismissed" ? "dismissed" : "resolved");
          setHideMessage(false);
        }}>
          <option value="resolved">Risolvi</option>
          <option value="dismissed">Archivia</option>
        </select>
      </label>
      <label>Motivazione della decisione
        <textarea required minLength={5} maxLength={500} rows={3} disabled={busy} value={resolution} onChange={event => setResolution(event.target.value)} />
      </label>
      {canHideMessage && <label className="checkbox-label">
        <input type="checkbox" checked={hideMessage} disabled={busy} onChange={event => setHideMessage(event.target.checked)} />
        <span>Rimuovi definitivamente il testo del messaggio</span>
      </label>}
      <button className="outline-button" disabled={busy || resolution.trim().length < 5}>Registra decisione</button>
    </form>}
    {busy && <p className="muted" role="status">Operazione in corso…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="form-notice" role="status">{notice}</p>}
  </article>;
}

export function AdminPanel({ ownUid }: { ownUid: string }) {
  const [users, setUsers] = useState<AdminUser[]>([]); const [cursor, setCursor] = useState<string | null>(null);
  const [email, setEmail] = useState(""); const [localSearch, setLocalSearch] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [detail, setDetail] = useState<AdminDetail | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [reportCursor, setReportCursor] = useState<ReportCursor | null>(null);
  const [reportFilter, setReportFilter] = useState("");
  const [caseReference, setCaseReference] = useState("");
  const [reportRevision, setReportRevision] = useState(0);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState("");
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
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
    let active = true;
    setReportsLoading(true);
    setReports([]);
    setReportsError("");
    setReportCursor(null);
    void call<ReportPage>("adminListReports", reportFilter ? { category: reportFilter } : {}).then(result => {
      if (active) {
        setReports(result.reports);
        setReportCursor(result.nextCursor);
      }
    }, e => {
      if (active) {
        setReports([]);
        setReportsError(errorMessage(e));
      }
    }).finally(() => {
      if (active) setReportsLoading(false);
    });
    return () => { active = false; };
  }, [reportRevision, reportFilter]);
  async function loadMoreReports() {
    if (!reportCursor || reportsLoading) return;
    setReportsLoading(true);
    setReportsError("");
    try {
      const result = await call<ReportPage>("adminListReports", { cursor: reportCursor, ...(reportFilter ? { category: reportFilter } : {}) });
      setReports(previous => [...previous, ...result.reports.filter(report => !previous.some(item => item.id === report.id))]);
      setReportCursor(result.nextCursor);
    } catch (e) {
      setReportsError(errorMessage(e));
    } finally { setReportsLoading(false); }
  }
  async function findCase(event: FormEvent) {
    event.preventDefault();
    setReportsError("");
    setBusy(true);
    try {
      const result = await call<{ report: Report }>("adminFindReport", { caseReference });
      setSelectedReport(result.report);
    } catch (e) {
      setReportsError(errorMessage(e));
    } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!detail) return;
    return onSnapshot(doc(firebaseServices().db, "deletionJobs", detail.uid), snapshot => {
      if (!snapshot.exists()) return;
      setDetail(old => old ? { ...old, deletion: snapshot.data() as AdminDetail["deletion"] } : null);
    }, e => setError(errorMessage(e)));
  }, [detail?.uid]);
  async function inspect(id: string) {
    setBusy(true); setError(""); setAction(null); setNotice("");
    try {
      setDetail(await call<AdminDetail>("adminGetUser", { targetUid: id }));
      setSelectedReport(null);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  function reviewReport(report: Report, status: Decision, resolution: string, hideMessage: boolean) {
    const updated = { ...report, status, resolution, hideMessage, reviewedBy: ownUid };
    setReports(previous => previous.filter(item => item.id !== report.id));
    setSelectedReport(previous => previous?.id === report.id ? updated : previous);
    setDetail(previous => previous && {
      ...previous,
      reports: previous.reports.map(item => item.id === report.id ? updated : item),
    });
    setReportRevision(previous => previous + 1);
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
    <section className="admin-report" aria-label="Segnalazioni aperte">
      <h2>Segnalazioni aperte</h2>
      <div className="admin-toolbar">
        <button type="button" className="text-button" disabled={reportsLoading} onClick={() => setReportRevision(previous => previous + 1)}>Aggiorna segnalazioni</button>
        {!reportsLoading && <span>{reports.length} in elenco, dalle più vecchie</span>}
      </div>
      <label className="real-form admin-local-filter">Categoria della coda
        <select value={reportFilter} disabled={reportsLoading} onChange={event => setReportFilter(event.target.value)}>
          <option value="">Tutte le categorie</option>
          {Object.entries(categoryName).map(([category, label]) => <option key={category} value={category}>{label}</option>)}
        </select>
      </label>
      <form className="admin-search real-form" onSubmit={findCase}>
        <label>Riferimento per il riesame<input value={caseReference} onChange={event => setCaseReference(event.target.value)} required minLength={36} maxLength={36} /></label>
        <button className="outline-button" disabled={busy}>Cerca segnalazione</button>
      </form>
      {reportsError && <p className="form-error" role="alert">{reportsError}</p>}
      {reportsLoading && <p className="muted" role="status">Caricamento segnalazioni…</p>}
      {!reports.length && (reportsLoading || reportsError) ? null
        : !reports.length ? <p className="muted">Nessuna segnalazione da esaminare.</p>
        : <div className="admin-users">{reports.map(report => <button key={report.id} type="button" className="admin-user-card" disabled={busy} onClick={() => {
          setError("");
          setSelectedReport(report);
        }}>
          <span>
            <strong>{reportCategory(report)}</strong>
            <small>{report.messageId ? "Messaggio" : "Profilo"}{report.createdAt ? ` · ${report.createdAt}` : ""}</small>
            <small className="monospace">UID segnalato: {report.targetUid}</small>
          </span>
          <Icon name="chevron" size={20} />
        </button>)}</div>}
      {reportCursor && <button className="outline-button" disabled={reportsLoading || busy} onClick={() => void loadMoreReports()}>Carica altre segnalazioni</button>}
    </section>
    <h2>Utenti</h2>
    <form className="admin-search real-form" onSubmit={e => { e.preventDefault(); void load(false, email.trim()); }}><label>Cerca un utente per email esatta<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="utente@esempio.it" required /></label><button className="outline-button" disabled={busy}><Icon name="search" size={18} />Cerca</button></form>
    <div className="admin-toolbar"><button className="text-button" disabled={busy} onClick={() => { setEmail(""); void load(); }}>Tutti gli utenti · aggiorna</button><span>{users.length} caricati</span></div>
    <label className="real-form admin-local-filter">Filtra i risultati caricati<input type="search" value={localSearch} onChange={e => setLocalSearch(e.target.value)} placeholder="Nome, email o UID" /></label>
    {!detail && !selectedReport && error && <p className="form-error" role="alert">{error}</p>}
    <div className="admin-users">{shown.map(user => <button key={user.uid} type="button" className="admin-user-card" disabled={busy} onClick={() => void inspect(user.uid)}>
      <BetaAvatar className="admin-avatar-cell" avatarId={user.profile?.avatarId} name={user.profile?.name} /><span><strong>{user.profile?.name || "Profilo non completato"}{user.profile ? `, ${user.profile.age}` : ""}</strong><small>{user.account?.email || "Email non disponibile"}</small><span className={`status-chip status-chip--${user.account?.status}`}>{statusName[user.account?.status || ""] || "Eliminato"}</span>{user.account?.role === "admin" && <span className="status-chip">Admin</span>}</span><Icon name="chevron" size={20} />
    </button>)}</div>
    {!users.length && !busy && <div className="empty-state"><Icon name="users" /><h3>Nessun utente trovato</h3><p>Cambia la ricerca o torna all’elenco completo.</p></div>}
    {cursor && <button className="outline-button" disabled={busy} onClick={() => void load(true)}>Carica altri 25 utenti</button>}{busy && <p role="status" className="muted">Caricamento…</p>}
    {selectedReport && <Dialog title="Esamina segnalazione" onClose={() => {
      if (!busy) { setSelectedReport(null); setError(""); }
    }}>
      <ReportCard key={selectedReport.id} report={selectedReport} onReview={(status, resolution, hideMessage) => {
        reviewReport(selectedReport, status, resolution, hideMessage);
      }} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="button" className="outline-button" disabled={busy} onClick={() => void inspect(selectedReport.targetUid)}>Esamina l’account segnalato</button>
    </Dialog>}
    {detail && <Dialog title="Esamina utente" onClose={() => { if (!busy) { setDetail(null); setAction(null); setError(""); } }}>
      <div className="admin-detail">
        <div className="admin-detail-heading"><BetaAvatar avatarId={detail.profile?.avatarId} name={detail.profile?.name} /><div><h3>{detail.profile?.name || "Profilo non completato"}</h3><span className="status-chip">{statusName[detail.account?.status || ""] || "Eliminato"}</span></div></div>
        <dl>
          <dt>UID</dt><dd className="monospace">{detail.uid}</dd>
          <dt>Email</dt><dd>{detail.authentication?.email || detail.account?.email || "—"}</dd>
          <dt>Email verificata</dt><dd>{detail.account?.emailVerified ? "Sì" : "No"}</dd>
          <dt>Stato account</dt><dd>{statusName[detail.account?.status || ""] || "Eliminato"}</dd>
          <dt>Ruolo</dt><dd>{detail.account?.role || "—"}</dd>
          <dt>Città</dt><dd>{detail.profile?.city || "—"}</dd>
          <dt>Genere</dt><dd>{detail.profile?.gender || "—"}</dd>
          <dt>Intenzioni</dt><dd>{detail.profile?.intentions.join(" · ") || "—"}</dd>
          <dt>Bio</dt><dd>{detail.profile?.bio || "—"}</dd>
          <dt>Ultima moderazione</dt><dd>{detail.account?.moderationReason || "—"}</dd>
        </dl>
        <h3>Segnalazioni ricevute {detail.reports.length === 50 ? "(ultime 50 disponibili)" : `(${detail.reports.length})`}</h3>
        {detail.reports.length ? detail.reports.map(report => <ReportCard key={report.id} report={report} onReview={(status, resolution, hideMessage) => {
          reviewReport(report, status, resolution, hideMessage);
        }} />) : <p className="muted">Nessuna segnalazione.</p>}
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
