import type { Auth } from "firebase/auth";
import { collection, doc, documentId, getDocFromServer as getDoc, getDocs, getDocsFromServer, increment, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, Timestamp, where, writeBatch, type DocumentData, type Firestore, type Transaction } from "firebase/firestore";
import {
  COMMUNITY_VERSION, DEFAULT_PREFERENCES, InputError, MATCHING_CONSENT_VERSION, REPORT_CATEGORIES,
  bool, directionId, keys, matchingConsentIsCurrent, object, pairId, preferencesInput, profileInput, text, uid,
} from "../domain.ts";
import { AppError } from "./errors.ts";
import { accountRecord, serialize } from "./records.ts";

// This is orchestration only. Firestore Rules repeat authorization and validation
// for every write, including requests made outside this application.
export function createOperations({ auth, db }: { auth: Auth; db: Firestore }) {
  const account = (id: string) => doc(db, "accounts", uid(id));
  const profile = (id: string) => doc(db, "profiles", uid(id));
  const now = serverTimestamp;
  const discovery = doc(db, "betaDiscovery", "current");
  function fail(message: string, code = "permission-denied"): never { throw new AppError(code, message); }
  function identity() { const user = auth.currentUser; if (!user || user.isAnonymous) fail("Accedi con un account Easy-D8.", "unauthenticated"); return user!; }
  function usable(data: DocumentData | undefined, active = true) {
    if (!data || ["blocked", "deleting"].includes(data.status)) fail("Account non disponibile o bloccato.");
    if (data.schemaVersion !== 2) fail("Il database deve essere aggiornato alla versione corrente.", "failed-precondition");
    if (active && (data.status !== "active" || !identity().emailVerified ||
      (data.role !== "admin" && !matchingConsentIsCurrent(data)))) fail("Verifica l’email e completa il profilo.", "failed-precondition");
  }
  async function own(tx: Transaction, active = true) { const u = identity(); const a = await tx.get(account(u.uid)); usable(a.data(), active); return a; }
  async function administrator() {
    const u = identity(); const [token, a] = await Promise.all([u.getIdTokenResult(), getDoc(account(u.uid))]); usable(a.data());
    if (token.claims.admin !== true || a.get("role") !== "admin") fail("Permesso amministratore richiesto."); return u;
  }
  function target(value: unknown, extra: string[] = []) { const v = object(value); keys(v, ["targetUid", ...extra]); const id = uid(v.targetUid); if (id === identity().uid) fail("Scegli un altro utente.", "invalid-argument"); return { v, id }; }
  function budgetData(data: DocumentData | undefined, action: string, operationId: string, useIncrement = false) {
    const fresh = data?.windowStartedAt instanceof Timestamp && Date.now() - data.windowStartedAt.toMillis() < 60_000;
    const maximum: Record<string, number> = { profile: 10, interactions: 40, messages: 30, reports: 5, adminWrite: 30 };
    const count = fresh ? Number(data?.count || 0) + 1 : 1;
    if (count > maximum[action]) fail("Troppe operazioni. Attendi un minuto.", "resource-exhausted");
    return { count: fresh && useIncrement ? increment(1) : count, windowStartedAt: fresh ? data!.windowStartedAt : now(), operationId, updatedAt: now() };
  }
  async function budget(tx: Transaction, action: string, operationId: string) {
    const ref = doc(db, "rateLimits", identity().uid, "actions", action);
    const update = budgetData((await tx.get(ref)).data(), action, operationId);
    return () => tx.set(ref, update);
  }
  async function pair(tx: Transaction, other: string) {
    const me = identity().uid;
    const [a, b, ab, ba] = await Promise.all([tx.get(profile(me)), tx.get(profile(other)), tx.get(doc(db, "blocks", directionId(me, other))), tx.get(doc(db, "blocks", directionId(other, me)))]);
    if (!a.exists() || !b.exists() || a.get("status") !== "active" || b.get("status") !== "active" || !a.get("visible") || !b.get("visible")) fail("Profilo non disponibile.", "failed-precondition");
    if (ab.exists() || ba.exists()) fail("Interazione non disponibile.");
  }
  function matchingIsActive(data: DocumentData) {
    return data.status === "active" && data.profileComplete === true && matchingConsentIsCurrent(data);
  }
  function notifyDiscovery(tx: Transaction, account: DocumentData, active: boolean, visible: boolean) {
    const wasActive = matchingIsActive(account);
    if (wasActive !== active || (active && account.preferences.visible !== visible)) {
      tx.set(discovery, { updatedAt: now() });
    }
  }
  async function savePreferencesPatch(patch: DocumentData) {
    await runTransaction(db, async tx => {
      const a = await own(tx, false);
      const previous = a.data()!;
      const preferences = preferencesInput({ ...previous.preferences, ...patch });
      const spend = await budget(tx, "profile", "preferences");
      const active = matchingIsActive(previous);
      spend();
      tx.update(a.ref, { preferences, updatedAt: now() });
      if (previous.profileComplete && previous.preferences.visible !== preferences.visible) {
        tx.update(profile(a.id), { visible: active && preferences.visible, updatedAt: now() });
      }
      notifyDiscovery(tx, previous, active, preferences.visible);
    });
    return { ok: true };
  }
  function matchIdentifier(value: unknown) {
    const id = text(value, "Match", 3, 257);
    if (!/^[A-Za-z0-9_-]+~[A-Za-z0-9_-]+$/.test(id)) fail("Identificativo match non valido.", "invalid-argument");
    return id;
  }
  function messageIdentifier(value: unknown) {
    const id = text(value, "Messaggio", 16, 80);
    if (!/^[A-Za-z0-9_-]+$/.test(id)) fail("Identificativo messaggio non valido.", "invalid-argument");
    return id;
  }
  function reportDetails(value: Record<string, unknown>) {
    const category = REPORT_CATEGORIES.find(category => category === value.category);
    if (!category) fail("Seleziona un motivo per la segnalazione.", "invalid-argument");
    return { category, reason: text(value.reason ?? "", "Descrizione", 0, 1000) };
  }
  function reportIdentifier(value: unknown) {
    const id = text(value, "Segnalazione", 1, 467);
    if (!/^[A-Za-z0-9_~-]+$/.test(id)) fail("Identificativo segnalazione non valido.", "invalid-argument");
    return id;
  }
  const operations = {
    async initializeAccount() {
      const u = identity();
      await runTransaction(db, async tx => {
        const ref = account(u.uid); const a = await tx.get(ref); const job = await tx.get(doc(db, "deletionJobs", u.uid));
        if (job.exists()) return;
        const metadata = { email: u.email || "", emailLower: (u.email || "").toLowerCase(), emailVerified: u.emailVerified, updatedAt: now() };
        if (!a.exists()) { tx.set(ref, { ...metadata, schemaVersion: 2, role: "user", status: "pending", profileComplete: false, preferences: DEFAULT_PREFERENCES, createdAt: now() }); return; }
        const data = a.data();
        if (["blocked", "deleting"].includes(data.status)) return; // Let the UI display the moderation reason.
        usable(data, false);
        const p = data.profileComplete ? await tx.get(profile(u.uid)) : null;
        const status = u.emailVerified && (data.role === "admin" || (data.profileComplete && matchingConsentIsCurrent(data))) ? "active" : "pending";
        tx.update(ref, { ...metadata, status });
        notifyDiscovery(tx, data, matchingIsActive({ ...data, status }), data.preferences.visible);
        if (p?.exists() && (p.get("status") !== status || status === "active")) {
          const birth = data.birthDate.toDate(); const today = new Date(); let age = today.getUTCFullYear() - birth.getUTCFullYear();
          if (today.getUTCMonth() < birth.getUTCMonth() || (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())) age--;
          tx.update(p.ref, { status, age, visible: status === "active" && matchingConsentIsCurrent(data) && data.preferences.visible, updatedAt: now() });
        }
      }); return { ok: true };
    },
    async saveProfile(value: unknown) {
      const u = identity(); const input = profileInput(value); if (!u.emailVerified) fail("Verifica l’email prima di completare il profilo.");
      await runTransaction(db, async tx => {
        const a = await own(tx, false); const old = await tx.get(profile(u.uid)); const spend = await budget(tx, "profile", "profile");
        const date = Timestamp.fromDate(new Date(input.birthDate + "T00:00:00Z"));
        if (a.get("birthDate") && !a.get("birthDate").isEqual(date)) fail("La data di nascita non può essere modificata.");
        const { birthDate: _, visible: requestedVisibility, ...fields } = input;
        const visible = requestedVisibility ?? a.get("preferences.visible");
        const wasCurrent = matchingConsentIsCurrent(a.data()!);
        if (requestedVisibility === undefined && !wasCurrent) {
          fail("Per riattivare il profilo conferma il consenso al matching.", "failed-precondition");
        }
        spend();
        tx.update(a.ref, {
          birthDate: date,
          profileComplete: true,
          status: "active",
          preferences: { ...a.get("preferences"), visible },
          communityAcceptedAt: a.get("communityVersion") === COMMUNITY_VERSION ? a.get("communityAcceptedAt") : now(),
          communityVersion: COMMUNITY_VERSION,
          matchingConsent: wasCurrent ? a.get("matchingConsent") : { version: MATCHING_CONSENT_VERSION, acceptedAt: now(), withdrawnAt: null },
          updatedAt: now(),
        });
        tx.set(profile(u.uid), { ...fields, visible, schemaVersion: 3, status: "active", verified: false, createdAt: old.get("createdAt") || now(), updatedAt: now() });
        notifyDiscovery(tx, a.data()!, true, visible);
      }); return { ok: true };
    },
    async saveFilters(value: unknown) {
      const filters = object(value);
      keys(filters, ["ageMin", "ageMax", "gender", "city", "intentions"]);
      const { visible: _, ...validated } = preferencesInput({ ...filters, visible: false });
      return savePreferencesPatch(validated);
    },
    async setProfileVisibility(value: unknown) {
      const input = object(value);
      keys(input, ["visible"]);
      return savePreferencesPatch({ visible: bool(input.visible) });
    },
    async withdrawMatchingConsent() {
      const { uid: id } = identity();
      await runTransaction(db, async tx => {
        const a = await tx.get(account(id));
        if (!matchingConsentIsCurrent(a.data() || {})) return;
        const p = await tx.get(profile(id));
        const status = a.get("status") === "active" && a.get("role") !== "admin" ? "pending" : a.get("status");
        tx.update(a.ref, { "matchingConsent.withdrawnAt": now(), status, updatedAt: now() });
        if (p.exists() && status !== "blocked") tx.update(p.ref, { visible: false, status, updatedAt: now() });
        notifyDiscovery(tx, a.data()!, false, false);
      });
      return { ok: true };
    },
    async requestDataExport() {
      const ref = doc(db, "privacyRequests", identity().uid);
      await runTransaction(db, async tx => {
        const existing = await tx.get(ref);
        if (existing.get("status") === "open") return;
        tx.set(ref, { status: "open", createdAt: now(), updatedAt: now() });
      });
      return { status: "open" };
    },
    async requestAccountDeletion() {
      const { uid: id } = identity();
      await runTransaction(db, async tx => {
        const a = await tx.get(account(id));
        const p = await tx.get(profile(id));
        const job = await tx.get(doc(db, "deletionJobs", id));
        if (job.exists()) return;
        if (!a.exists()) fail("Account non disponibile.");
        if (a.get("role") === "admin") fail("Contatta l’assistenza per eliminare un account amministratore.");
        tx.update(a.ref, { status: "deleting", updatedAt: now() });
        if (p.exists()) tx.update(p.ref, { status: "deleting", visible: false, updatedAt: now() });
        tx.set(job.ref, { targetUid: id, requestedBy: id, status: "queued", attempts: 0, createdAt: now(), updatedAt: now() });
        notifyDiscovery(tx, a.data()!, false, false);
      });
      return { status: "queued" };
    },
    async setSaved(value: unknown) {
      const { v, id } = target(value, ["saved"]); const saved = bool(v.saved); const me = identity().uid;
      await runTransaction(db, async tx => { await own(tx); if (saved) await pair(tx, id); const spend = await budget(tx, "interactions", `saved/${id}`); spend(); const ref = doc(db, "accounts", me, "saved", id); if (saved) tx.set(ref, { targetUid: id, createdAt: now() }); else tx.delete(ref); }); return { ok: true };
    },
    async passProfile(value: unknown) {
      const { id } = target(value); const me = identity().uid;
      await runTransaction(db, async tx => { await own(tx); const spend = await budget(tx, "interactions", `passes/${id}`); spend(); tx.set(doc(db, "accounts", me, "passes", id), { targetUid: id, createdAt: now() }); }); return { ok: true };
    },
    async resetPasses(): Promise<{ ok: boolean }> {
      const me = identity().uid; const docs = await getDocs(query(collection(db, "accounts", me, "passes"), limit(400)));
      while (!docs.empty) { const batch = writeBatch(db); docs.forEach(d => batch.delete(d.ref)); await batch.commit(); return operations.resetPasses(); } return { ok: true };
    },
    async likeProfile(value: unknown) {
      const { id } = target(value); const me = identity().uid; const matchId = pairId(me, id);
      const ref = doc(db, "matches", matchId);
      const ownInterest = doc(db, "likes", directionId(me, id));
      const members = [me, id].sort();
      function existingResult(match: DocumentData | undefined) {
        if (match?.schemaVersion !== 3 || !Array.isArray(match.members) ||
            match.members.length !== 2 || !members.every((member, index) => match.members[index] === member)) return;
        if (match.status === "closed") return { matched: false, matchId: null, closed: true };
        if (match.status === "active") return { matched: true, matchId };
      }

      const previous = existingResult((await getDoc(ref)).data());
      if (previous) return previous;
      // Record the user's interest before asking whether the other member reciprocated.
      if (!(await getDoc(ownInterest)).exists()) {
        const quota = doc(db, "rateLimits", me, "actions", "interactions");
        const budget = (await getDoc(quota)).data();
        const batch = writeBatch(db);
        batch.set(quota, budgetData(budget, "interactions", `like/${id}`, true), { merge: true });
        batch.set(ownInterest, { fromUid: me, toUid: id, createdAt: now() });
        try {
          await batch.commit();
        } catch (error) {
          if ((error as { code?: string }).code !== "permission-denied") throw error;
          if (!(await getDoc(ownInterest)).exists()) throw error;
        }
      }
      const reverse = await getDoc(doc(db, "likes", directionId(id, me)));
      if (!reverse.exists()) return { matched: false, matchId: null };

      try {
        await setDoc(ref, { members, schemaVersion: 3, status: "active", lastMessageId: "", createdAt: now(), updatedAt: now() });
      } catch (error) {
        if ((error as { code?: string }).code !== "permission-denied") throw error;
        // A reciprocal peer may have created or closed the same canonical match in the meantime.
        const concurrent = existingResult((await getDoc(ref)).data());
        if (concurrent) return concurrent;
        throw error;
      }
      return { matched: true, matchId };
    },
    async closeMatch(value: unknown) {
      const v = object(value); keys(v, ["matchId"]);
      const ref = doc(db, "matches", matchIdentifier(v.matchId));
      await runTransaction(db, async tx => {
        const match = await tx.get(ref);
        if (!match.exists() || !match.get("members").includes(identity().uid)) fail("Match non disponibile.");
        if (match.get("status") === "closed") return;
        tx.update(ref, { status: "closed", updatedAt: now() });
      });
      return { ok: true };
    },
    async sendMessage(value: unknown) {
      const u = identity(); const v = object(value); keys(v, ["matchId", "messageId", "text"]);
      const matchId = matchIdentifier(v.matchId); const messageId = messageIdentifier(v.messageId); const body = text(v.text, "Messaggio", 1, 2000);
      await runTransaction(db, async tx => {
        await own(tx); const ref = doc(db, "matches", matchId); const m = await tx.get(ref); const messageRef = doc(db, "matches", matchId, "messages", messageId); const old = await tx.get(messageRef); const spend = await budget(tx, "messages", `${matchId}/${messageId}`);
        if (!m.exists() || !m.get("members").includes(u.uid)) fail("Chat non disponibile.");
        if (old.exists()) { if (old.get("senderUid") !== u.uid || old.get("text") !== body) fail("Identificativo già utilizzato.", "already-exists"); return; }
        spend(); tx.set(messageRef, { senderUid: u.uid, text: body, createdAt: now() }); tx.update(ref, { lastMessageId: messageId, updatedAt: now() });
      }); return { ok: true, messageId };
    },
    async blockProfile(value: unknown) {
      const { id, v } = target(value, ["blocked"]); const blocked = bool(v.blocked); const me = identity().uid;
      await runTransaction(db, async tx => { await own(tx); const spend = await budget(tx, "interactions", `block/${id}`); spend(); const ref = doc(db, "blocks", directionId(me, id)); if (blocked) tx.set(ref, { fromUid: me, toUid: id, participants: [me, id], createdAt: now() }); else tx.delete(ref); }); return { ok: true };
    },
    async reportProfile(value: unknown) {
      const { id, v } = target(value, ["category", "reason"]);
      const details = reportDetails(v);
      const ref = doc(collection(db, "reports"));
      const fromUid = identity().uid;
      const caseReference = crypto.randomUUID();
      await runTransaction(db, async tx => {
        const spend = await budget(tx, "reports", ref.id);
        spend();
        tx.set(ref, { fromUid, targetUid: id, ...details, status: "open", createdAt: now(), caseReference });
        tx.set(doc(db, "reportReferences", caseReference), { reportId: ref.id, fromUid });
      });
      return { caseReference, status: "open", alreadyReported: false };
    },
    async reportMessage(value: unknown) {
      const { id, v } = target(value, ["matchId", "messageId", "category", "reason"]);
      const matchId = matchIdentifier(v.matchId);
      const messageId = messageIdentifier(v.messageId);
      const details = reportDetails(v);
      const fromUid = identity().uid;
      const ref = doc(db, "reports", `${matchId}~${messageId}~${fromUid}`);
      const caseReference = crypto.randomUUID();
      return runTransaction(db, async tx => {
        const existing = await tx.get(ref);
        if (existing.exists()) {
          if (existing.get("targetUid") !== id) fail("Segnalazione non disponibile.");
          const previousReference = existing.get("caseReference");
          if (!previousReference) {
            tx.update(ref, { caseReference });
            tx.set(doc(db, "reportReferences", caseReference), { reportId: ref.id, fromUid });
          }
          return { caseReference: previousReference || caseReference, status: existing.get("status"), alreadyReported: true };
        }
        const spend = await budget(tx, "reports", ref.id);
        spend();
        tx.set(ref, { fromUid, targetUid: id, ...details, matchId, messageId, status: "open", createdAt: now(), caseReference });
        tx.set(doc(db, "reportReferences", caseReference), { reportId: ref.id, fromUid });
        return { caseReference, status: "open", alreadyReported: false };
      });
    },
    async adminReadReportMessage(value: unknown) {
      await administrator();
      const v = object(value); keys(v, ["reportId"]);
      const report = await getDoc(doc(db, "reports", reportIdentifier(v.reportId)));
      const match = report.get("matchId"), message = report.get("messageId");
      if (report.get("status") !== "open" || !match || !message) return { message: null };
      try {
        const snapshot = await getDoc(doc(db, "matches", match, "messages", message));
        return { message: snapshot.exists() ? serialize(snapshot.data()) : null };
      } catch (error) {
        if ((error as { code?: string }).code === "permission-denied") return { message: null };
        throw error;
      }
    },
    async adminResolveReport(value: unknown) {
      const reviewer = await administrator();
      const v = object(value); keys(v, ["reportId", "status", "resolution", "hideMessage"]);
      const ref = doc(db, "reports", reportIdentifier(v.reportId));
      const status = v.status;
      const hideMessage = bool(v.hideMessage);
      if (status !== "resolved" && status !== "dismissed") fail("Scegli un esito valido.", "invalid-argument");
      if (status === "dismissed" && hideMessage) fail("Puoi oscurare un messaggio quando accogli la segnalazione.", "invalid-argument");
      const resolution = text(v.resolution, "Motivazione", 5, 500);
      const appliedHide = await runTransaction(db, async tx => {
        const report = await tx.get(ref);
        if (report.get("status") !== "open") fail("Segnalazione già esaminata o non disponibile.", "failed-precondition");
        let removeText = false;
        if (hideMessage) {
          const match = report.get("matchId"), message = report.get("messageId");
          if (!match || !message) fail("Segnalazione senza messaggio.", "failed-precondition");
          const item = await tx.get(doc(db, "matches", match, "messages", message));
          if (!item.exists()) fail("Messaggio non disponibile.", "failed-precondition");
          removeText = !item.get("hiddenAt");
          if (removeText) tx.update(item.ref, { text: "", hiddenAt: now() });
        }
        tx.update(ref, { status, resolution, hideMessage: removeText, reviewedBy: reviewer.uid, reviewedAt: now() });
        return removeText;
      });
      return { ok: true, hideMessage: appliedHide };
    },
    async adminListUsers(value: unknown) {
      await administrator(); const v = object(value); keys(v, ["cursor", "email"]);
      const clauses = v.email ? [where("emailLower", "==", text(v.email, "Email", 3, 254).toLowerCase())] : [orderBy(documentId()), ...(v.cursor ? [startAfter(uid(v.cursor))] : [])];
      const snap = await getDocsFromServer(query(collection(db, "accounts"), ...clauses, limit(25)));
      const users = await Promise.all(snap.docs.map(async a => { const p = await getDoc(profile(a.id)); return { uid: a.id, account: accountRecord(a.data()), profile: p.exists() ? p.data() : null }; }));
      return { users, nextCursor: !v.email && snap.size === 25 ? snap.docs.at(-1)!.id : null };
    },
    async adminListReports(value: unknown) {
      await administrator();
      const v = object(value); keys(v, ["cursor", "category"]);
      if (v.category !== undefined && !REPORT_CATEGORIES.includes(v.category as typeof REPORT_CATEGORIES[number])) {
        fail("Categoria non valida.", "invalid-argument");
      }
      const cursor = v.cursor ? object(v.cursor) : undefined;
      const clauses = [where("status", "==", "open")];
      if (v.category) clauses.push(where("category", "==", v.category));
      const reports = await getDocsFromServer(query(
        collection(db, "reports"), ...clauses, orderBy("createdAt"), orderBy(documentId()),
        ...(cursor ? [startAfter(new Timestamp(Number(cursor.seconds), Number(cursor.nanoseconds)), reportIdentifier(cursor.id))] : []),
        limit(50),
      ));
      const last = reports.size === 50 ? reports.docs.at(-1) : undefined;
      const createdAt = last?.get("createdAt") as Timestamp | undefined;
      return {
        reports: reports.docs.map(report => ({ id: report.id, ...serialize(report.data()) })),
        nextCursor: last && createdAt ? { id: last.id, seconds: createdAt.seconds, nanoseconds: createdAt.nanoseconds } : null,
      };
    },
    async adminFindReport(value: unknown) {
      await administrator();
      const v = object(value); keys(v, ["caseReference"]);
      const reference = text(v.caseReference, "Riferimento", 36, 36).toLowerCase();
      if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(reference)) fail("Riferimento non valido.", "invalid-argument");
      const entry = await getDoc(doc(db, "reportReferences", reference));
      if (!entry.exists()) fail("Nessuna segnalazione con questo riferimento.", "not-found");
      const report = await getDoc(doc(db, "reports", reportIdentifier(entry.get("reportId"))));
      if (!report.exists() || report.get("caseReference") !== reference) fail("Segnalazione non disponibile.", "not-found");
      return { report: { id: report.id, ...serialize(report.data()) } };
    },
    async adminGetUser(value: unknown) {
      await administrator(); const v = object(value); keys(v, ["targetUid"]); const id = uid(v.targetUid);
      const [a, p, reports, job] = await Promise.all([getDoc(account(id)), getDoc(profile(id)), getDocsFromServer(query(collection(db, "reports"), where("targetUid", "==", id), orderBy("createdAt", "desc"), limit(50))), getDoc(doc(db, "deletionJobs", id))]);
      if (!a.exists() && !job.exists()) fail("Utente non trovato.", "not-found");
      return { uid: id, account: a.exists() ? accountRecord(a.data()) : null, profile: p.exists() ? p.data() : null, authentication: null, reports: reports.docs.map(d => ({ id: d.id, ...serialize(d.data()) })), deletion: job.exists() ? job.data() : null };
    },
    async adminSetStatus(value: unknown) { const { id, v } = target(value, ["blocked", "reason"]); return moderate(id, bool(v.blocked) ? "block" : "unblock", text(v.reason, "Motivo", 5, 500)); },
    async adminRequestDeletion(value: unknown) { const { id, v } = target(value, ["reason", "confirmation"]); if (v.confirmation !== id) fail("Conferma con l’UID esatto.", "invalid-argument"); return moderate(id, "delete-request", text(v.reason, "Motivo", 5, 500)); },
  };
  async function moderate(id: string, action: string, reason: string) {
    const u = await administrator(); const auditRef = doc(collection(db, "adminAudit"));
    await runTransaction(db, async tx => {
      const a = await tx.get(account(id)); const p = await tx.get(profile(id)); const job = await tx.get(doc(db, "deletionJobs", id)); const spend = await budget(tx, "adminWrite", id);
      if (!a.exists() || a.get("role") === "admin" || (a.get("status") === "deleting" && action !== "delete-request")) fail("Operazione non disponibile.");
      if (action === "delete-request" && job.exists() && job.get("status") !== "error") return;
      const status = action === "delete-request" ? "deleting" : action === "block" ? "blocked" :
        a.get("emailVerified") && a.get("profileComplete") && matchingConsentIsCurrent(a.data()!) ? "active" : "pending";
      spend(); tx.update(a.ref, { status, moderationReason: reason, moderatedAt: now(), lastAdminActionId: auditRef.id, updatedAt: now() });
      if (p.exists()) tx.update(p.ref, { status, visible: status === "active" && a.get("preferences").visible, updatedAt: now() });
      tx.set(auditRef, { actorUid: u.uid, targetUid: id, action, createdAt: now() });
      notifyDiscovery(tx, a.data()!, matchingIsActive({ ...a.data(), status }), a.get("preferences.visible"));
      if (action === "delete-request") tx.set(doc(db, "deletionJobs", id), { targetUid: id, requestedBy: u.uid, status: "queued", attempts: 0, createdAt: job.get("createdAt") || now(), updatedAt: now() });
    }); return { ok: true, ...(action === "delete-request" ? { status: "queued" } : {}) };
  }
  return async (name: string, data: unknown = {}): Promise<any> => {
    if (!(name in operations) || !Object.hasOwn(operations, name)) fail("Operazione non disponibile.", "invalid-argument");
    try { return await (operations[name as keyof typeof operations] as (data: unknown) => Promise<unknown>)(data); }
    catch (e) { if (e instanceof InputError) throw new AppError("invalid-argument", e.message); throw e; }
  };
}
