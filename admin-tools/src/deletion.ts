import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp, type DocumentData } from "firebase-admin/firestore";
import { auth, db } from "./firebase.js";
import { uid } from "./domain.js";
import { deleteReport, privacyRequestResolved } from "./privacy.js";

const now = () => FieldValue.serverTimestamp();
const LEASE_MS = 120_000;
type DeletionResult = "complete" | "busy" | "waiting-export" | "admin-account" | "account-not-deleting";
export function deletionReadyAt(data: DocumentData): number {
  if (data.status === "processing") return data.leaseExpiresAt instanceof Timestamp ? data.leaseExpiresAt.toMillis() : 0;
  return data.nextAttemptAt instanceof Timestamp ? data.nextAttemptAt.toMillis() : 0;
}
async function removeQuery(collection: string, field: string, target: string, array = false) {
  for (;;) {
    const page = await db.collection(collection).where(field, array ? "array-contains" : "==", target).limit(100).get();
    if (page.empty) break;
    for (const doc of page.docs) {
      if (collection === "reports") {
        await db.runTransaction(async tx => deleteReport(tx, await tx.get(doc.ref)));
      } else {
        await db.recursiveDelete(doc.ref);
      }
    }
  }
}

/** Durable, idempotent job. A lease recovers interrupted jobs after a server restart. */
export async function processDeletion(value: string, options: { ignoreBackoff?: boolean } = {}): Promise<DeletionResult> {
  const target = uid(value); const ref = db.doc(`deletionJobs/${target}`); const owner = randomUUID();
  const exportRequest = db.doc(`privacyRequests/${target}`);
  const account = db.doc(`accounts/${target}`);
  const acquired = await db.runTransaction(async tx => {
    const [doc, request, targetAccount] = await tx.getAll(ref, exportRequest, account);
    const data = doc.data();
    if (data?.status === "complete") return "complete";
    if (!data || !["queued", "processing", "error"].includes(data.status)) return "busy";
    if (targetAccount.get("role") === "admin") return "admin-account";
    // A resumed deletion may have already removed the account document.
    if (targetAccount.exists && targetAccount.get("status") !== "deleting") return "account-not-deleting";
    if ((data.status === "processing" || !options.ignoreBackoff) && deletionReadyAt(data) > Date.now()) return "busy";
    if (request.exists && !privacyRequestResolved(request.data()!)) return "waiting-export";
    tx.update(ref, { status: "processing", owner, leaseExpiresAt: Timestamp.fromMillis(Date.now() + LEASE_MS), attempts: FieldValue.increment(1), updatedAt: now() });
    return "acquired";
  });
  if (acquired !== "acquired") return acquired;

  let renewing = false;
  const heartbeat = setInterval(() => {
    if (renewing) return; renewing = true;
    void db.runTransaction(async tx => {
      const job = await tx.get(ref);
      if (job.get("owner") === owner && job.get("status") === "processing") tx.update(ref, { leaseExpiresAt: Timestamp.fromMillis(Date.now() + LEASE_MS) });
    }).catch(() => { /* On connection loss the lease expires; cleanup remains idempotent. */ }).finally(() => { renewing = false; });
  }, LEASE_MS / 3);
  heartbeat.unref();
  try {
    try { await auth.updateUser(target, { disabled: true }); await auth.revokeRefreshTokens(target); }
    catch (e) { if ((e as { code?: string }).code !== "auth/user-not-found") throw e; }
    const directory = db.doc("betaDirectory/current");
    await db.runTransaction(async tx => {
      const current = await tx.get(directory);
      const slots = await tx.get(db.collection("betaDiscoverySlots").where("uid", "==", target));
      const uids: unknown = current.get("uids");
      if (Array.isArray(uids) && uids.includes(target)) tx.update(directory, { uids: FieldValue.arrayRemove(target) });
      for (const slot of slots.docs) tx.delete(slot.ref);
      if (!slots.empty) tx.set(db.doc("betaDiscovery/current"), { updatedAt: now() });
      tx.delete(db.doc(`betaInvites/${target}`));
    });
    await removeQuery("matches", "members", target, true);
    // Explicit, minimized holds are stored separately from raw reports.
    for (const [collection, field] of [["likes", "fromUid"], ["likes", "toUid"], ["blocks", "fromUid"], ["blocks", "toUid"], ["reports", "fromUid"], ["reports", "targetUid"]]) await removeQuery(collection, field, target);
    for (const group of ["saved", "passes"]) {
      for (;;) {
        const page = await db.collectionGroup(group).where("targetUid", "==", target).limit(100).get();
        if (page.empty) break;
        const writer = db.bulkWriter(); page.forEach(d => writer.delete(d.ref)); await writer.close();
      }
    }
    await db.recursiveDelete(db.doc(`rateLimits/${target}`));
    await db.recursiveDelete(account);
    await db.doc(`profiles/${target}`).delete();
    await exportRequest.delete();
    try { await auth.deleteUser(target); } catch (e) { if ((e as { code?: string }).code !== "auth/user-not-found") throw e; }
    await db.runTransaction(async tx => {
      const job = await tx.get(ref);
      if (job.get("owner") === owner) tx.set(ref, { status: "complete", createdAt: job.get("createdAt") ?? now(), completedAt: now() });
    });
    return (await ref.get()).get("status") === "complete" ? "complete" : "busy";
  } catch (error) {
    await db.runTransaction(async tx => {
      const job = await tx.get(ref);
      if (job.get("owner") === owner && job.get("status") !== "complete") {
        const delay = Math.min(300_000, 10_000 * 2 ** Math.min(5, Math.max(0, Number(job.get("attempts") || 1) - 1)));
        tx.update(ref, { status: "error", error: "Cancellazione incompleta; verrà ritentata.", nextAttemptAt: Timestamp.fromMillis(Date.now() + delay), owner: FieldValue.delete(), leaseExpiresAt: FieldValue.delete(), updatedAt: now() });
      }
    });
    throw new Error("Deletion job requires retry", { cause: error });
  } finally { clearInterval(heartbeat); }
}
