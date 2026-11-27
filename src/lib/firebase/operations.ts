import type { Auth } from "firebase/auth";
import { collection, doc, documentId, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, Timestamp, where, writeBatch, type DocumentData, type Firestore, type Transaction } from "firebase/firestore";
import { DEFAULT_PREFERENCES, InputError, bool, directionId, keys, object, pairId, preferencesInput, profileInput, text, uid } from "../domain.ts";
import { AppError } from "./errors.ts";
import { accountRecord, serialize } from "./records.ts";

// This is orchestration only. Firestore Rules repeat authorization and validation
// for every write, including requests made outside this application.
export function createOperations({ auth, db }: { auth: Auth; db: Firestore }) {
  const account = (id: string) => doc(db, "accounts", uid(id));
  const profile = (id: string) => doc(db, "profiles", uid(id));
  const now = serverTimestamp;
  function fail(message: string, code = "permission-denied"): never { throw new AppError(code, message); }
  function identity() { const user = auth.currentUser; if (!user || user.isAnonymous) fail("Accedi con un account Easy-D8.", "unauthenticated"); return user!; }
  function usable(data: DocumentData | undefined, active = true) {
    if (!data || ["blocked", "deleting"].includes(data.status)) fail("Account non disponibile o bloccato.");
    if (data.schemaVersion !== 2) fail("Il database deve essere aggiornato alla versione corrente.", "failed-precondition");
    if (active && (data.status !== "active" || !identity().emailVerified)) fail("Verifica l’email e completa il profilo.", "failed-precondition");
  }
  async function own(tx: Transaction, active = true) { const u = identity(); const a = await tx.get(account(u.uid)); usable(a.data(), active); return a; }
  async function administrator() {
    const u = identity(); const [token, a] = await Promise.all([u.getIdTokenResult(), getDoc(account(u.uid))]); usable(a.data());
    if (token.claims.admin !== true || a.get("role") !== "admin") fail("Permesso amministratore richiesto."); return u;
  }
  function target(value: unknown, extra: string[] = []) { const v = object(value); keys(v, ["targetUid", ...extra]); const id = uid(v.targetUid); if (id === identity().uid) fail("Scegli un altro utente.", "invalid-argument"); return { v, id }; }
  async function budget(tx: Transaction, action: string, operationId: string) {
    const ref = doc(db, "rateLimits", identity().uid, "actions", action); const old = await tx.get(ref);
    const data = old.data(); const fresh = data?.windowStartedAt instanceof Timestamp && Date.now() - data.windowStartedAt.toMillis() < 60_000;
    const maximum: Record<string, number> = { profile: 10, interactions: 40, messages: 30, reports: 5, adminWrite: 30 };
    const count = fresh ? Number(data?.count || 0) + 1 : 1;
    if (count > maximum[action]) fail("Troppe operazioni. Attendi un minuto.", "resource-exhausted");
    return () => tx.set(ref, { count, windowStartedAt: fresh ? data!.windowStartedAt : now(), operationId, updatedAt: now() });
  }
  async function pair(tx: Transaction, other: string) {
    const me = identity().uid;
    const [a, b, ab, ba] = await Promise.all([tx.get(profile(me)), tx.get(profile(other)), tx.get(doc(db, "blocks", directionId(me, other))), tx.get(doc(db, "blocks", directionId(other, me)))]);
    if (!a.exists() || !b.exists() || a.get("status") !== "active" || b.get("status") !== "active" || !a.get("visible") || !b.get("visible")) fail("Profilo non disponibile.", "failed-precondition");
    if (ab.exists() || ba.exists()) fail("Interazione non disponibile."); return [a.data(), b.data()];
  }
  const summary = (p: DocumentData) => ({ name: p.name, age: p.age, imageUrl: p.imageUrl, city: p.city });
  const operations = {
    async initializeAccount() {
      const u = identity();
      await runTransaction(db, async tx => {
        const ref = account(u.uid); const a = await tx.get(ref); const job = await tx.get(doc(db, "deletionJobs", u.uid));
        if (job.exists()) fail("Account in eliminazione o eliminato.");
        const metadata = { email: u.email || "", emailLower: (u.email || "").toLowerCase(), emailVerified: u.emailVerified, updatedAt: now() };
        if (!a.exists()) { tx.set(ref, { ...metadata, schemaVersion: 2, role: "user", status: "pending", profileComplete: false, preferences: DEFAULT_PREFERENCES, createdAt: now() }); return; }
        const data = a.data();
        if (["blocked", "deleting"].includes(data.status)) return; // Let the UI display the moderation reason.
        usable(data, false);
        const p = data.profileComplete ? await tx.get(profile(u.uid)) : null;
        const status = u.emailVerified && (data.profileComplete || data.role === "admin") ? "active" : "pending";
        tx.update(ref, { ...metadata, status });
        if (p?.exists()) {
          const birth = data.birthDate.toDate(); const today = new Date(); let age = today.getUTCFullYear() - birth.getUTCFullYear();
          if (today.getUTCMonth() < birth.getUTCMonth() || (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())) age--;
          tx.update(p.ref, { status, age, visible: status === "active" && data.preferences.visible, updatedAt: now() });
        }
      }); return { ok: true };
    },
    async saveProfile(value: unknown) {
      const u = identity(); const input = profileInput(value); if (!u.emailVerified) fail("Verifica l’email prima di completare il profilo.");
      await runTransaction(db, async tx => {
        const a = await own(tx, false); const old = await tx.get(profile(u.uid)); const spend = await budget(tx, "profile", "profile");
        const date = Timestamp.fromDate(new Date(input.birthDate + "T00:00:00Z"));
        if (a.get("birthDate") && !a.get("birthDate").isEqual(date)) fail("La data di nascita non può essere modificata.");
        const { birthDate: _, ...fields } = input;
        spend(); tx.update(a.ref, { birthDate: date, profileComplete: true, status: "active", preferences: { ...a.get("preferences"), visible: input.visible }, communityAcceptedAt: a.get("communityAcceptedAt") || now(), communityVersion: "1", updatedAt: now() });
        tx.set(profile(u.uid), { ...fields, status: "active", verified: false, createdAt: old.get("createdAt") || now(), updatedAt: now() });
      }); return { ok: true };
    },
    async savePreferences(value: unknown) {
      const preferences = preferencesInput(value);
      await runTransaction(db, async tx => { const a = await own(tx, false); const spend = await budget(tx, "profile", "preferences"); spend(); tx.update(a.ref, { preferences, updatedAt: now() }); if (a.get("profileComplete")) tx.update(profile(a.id), { visible: preferences.visible, updatedAt: now() }); }); return { ok: true };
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
      return runTransaction(db, async tx => {
        await own(tx); const [a, b] = await pair(tx, id);
        const reverse = await tx.get(doc(db, "likes", directionId(id, me))); const ref = doc(db, "matches", matchId); const existing = await tx.get(ref); const spend = await budget(tx, "interactions", `like/${id}`);
        spend(); tx.set(doc(db, "likes", directionId(me, id)), { fromUid: me, toUid: id, createdAt: now() });
        if (!reverse.exists()) return { matched: false, matchId: null };
        if (!existing.exists()) tx.set(ref, { members: [me, id].sort(), memberProfiles: { [me]: summary(a), [id]: summary(b) }, status: "active", lastMessage: "", lastMessageId: "", createdAt: now(), updatedAt: now() });
        return { matched: true, matchId };
      });
    },
    async sendMessage(value: unknown) {
      const u = identity(); const v = object(value); keys(v, ["matchId", "messageId", "text"]);
      const matchId = text(v.matchId, "Match", 3, 257); const messageId = text(v.messageId, "Messaggio", 16, 80); const body = text(v.text, "Messaggio", 1, 2000);
      if (!/^[A-Za-z0-9_-]+~[A-Za-z0-9_-]+$/.test(matchId) || !/^[A-Za-z0-9_-]+$/.test(messageId)) fail("Identificativo non valido.", "invalid-argument");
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
      const { id, v } = target(value, ["reason"]); const reason = text(v.reason, "Motivo", 10, 1000); const me = identity().uid; const ref = doc(collection(db, "reports"));
      await runTransaction(db, async tx => { await own(tx); const spend = await budget(tx, "reports", ref.id); spend(); tx.set(ref, { fromUid: me, targetUid: id, reason, status: "open", createdAt: now() }); }); return { ok: true };
    },
    async adminListUsers(value: unknown) {
      await administrator(); const v = object(value); keys(v, ["cursor", "email"]);
      const clauses = v.email ? [where("emailLower", "==", text(v.email, "Email", 3, 254).toLowerCase())] : [orderBy(documentId()), ...(v.cursor ? [startAfter(uid(v.cursor))] : [])];
      const snap = await getDocs(query(collection(db, "accounts"), ...clauses, limit(25)));
      const users = await Promise.all(snap.docs.map(async a => { const p = await getDoc(profile(a.id)); return { uid: a.id, account: accountRecord(a.data()), profile: p.exists() ? p.data() : null }; }));
      return { users, nextCursor: !v.email && snap.size === 25 ? snap.docs.at(-1)!.id : null };
    },
    async adminGetUser(value: unknown) {
      await administrator(); const v = object(value); keys(v, ["targetUid"]); const id = uid(v.targetUid);
      const [a, p, reports, job] = await Promise.all([getDoc(account(id)), getDoc(profile(id)), getDocs(query(collection(db, "reports"), where("targetUid", "==", id), orderBy("createdAt", "desc"), limit(50))), getDoc(doc(db, "deletionJobs", id))]);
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
      const status = action === "delete-request" ? "deleting" : action === "block" ? "blocked" : a.get("emailVerified") && a.get("profileComplete") ? "active" : "pending";
      spend(); tx.update(a.ref, { status, moderationReason: reason, moderatedAt: now(), lastAdminActionId: auditRef.id, updatedAt: now() });
      if (p.exists()) tx.update(p.ref, { status, visible: status === "active" && a.get("preferences").visible, updatedAt: now() });
      tx.set(auditRef, { actorUid: u.uid, targetUid: id, action, reason, createdAt: now() });
      if (action === "delete-request") tx.set(doc(db, "deletionJobs", id), { targetUid: id, requestedBy: u.uid, status: "queued", attempts: 0, createdAt: job.get("createdAt") || now(), updatedAt: now() });
    }); return { ok: true, ...(action === "delete-request" ? { status: "queued" } : {}) };
  }
  return async (name: string, data: unknown = {}): Promise<any> => {
    if (!(name in operations) || !Object.hasOwn(operations, name)) fail("Operazione non disponibile.", "invalid-argument");
    try { return await (operations[name as keyof typeof operations] as (data: unknown) => Promise<unknown>)(data); }
    catch (e) { if (e instanceof InputError) throw new AppError("invalid-argument", e.message); throw e; }
  };
}
