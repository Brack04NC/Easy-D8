import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp, type DocumentData } from "firebase-admin/firestore";
import { auth, db } from "./firebase.js";
import { uid } from "./domain.js";

const now = () => FieldValue.serverTimestamp();
const LEASE_MS = 120_000;
export function deletionReadyAt(data: DocumentData): number {
  if (data.status === "processing") return data.leaseExpiresAt instanceof Timestamp ? data.leaseExpiresAt.toMillis() : 0;
  return data.nextAttemptAt instanceof Timestamp ? data.nextAttemptAt.toMillis() : 0;
}
async function removeQuery(collection: string, field: string, target: string, array = false) {
  for (;;) {
    const page = await db.collection(collection).where(field, array ? "array-contains" : "==", target).limit(100).get();
    if (page.empty) break;
    for (const doc of page.docs) await db.recursiveDelete(doc.ref);
  }
}

/** Durable, idempotent job. A lease recovers interrupted jobs after a server restart. */
export async function processDeletion(value: string, options: { ignoreBackoff?: boolean } = {}): Promise<boolean> {
  const target = uid(value); const ref = db.doc(`deletionJobs/${target}`); const owner = randomUUID();
  const acquired = await db.runTransaction(async tx => {
    const doc = await tx.get(ref); const data = doc.data();
    if (!data || data.status === "complete") return false;
    if (!["queued", "processing", "error"].includes(data.status)) return false;
    if ((data.status === "processing" || !options.ignoreBackoff) && deletionReadyAt(data) > Date.now()) return false;
    tx.update(ref, { status: "processing", owner, leaseExpiresAt: Timestamp.fromMillis(Date.now() + LEASE_MS), attempts: FieldValue.increment(1), updatedAt: now() });
    return true;
  });
  if (!acquired) return (await ref.get()).get("status") === "complete";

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
    await removeQuery("matches", "members", target, true);
    for (const [collection, field] of [["likes", "fromUid"], ["likes", "toUid"], ["blocks", "fromUid"], ["blocks", "toUid"], ["reports", "fromUid"], ["reports", "targetUid"]]) await removeQuery(collection, field, target);
    for (const group of ["saved", "passes"]) {
      for (;;) {
        const page = await db.collectionGroup(group).where("targetUid", "==", target).limit(100).get();
        if (page.empty) break;
        const writer = db.bulkWriter(); page.forEach(d => writer.delete(d.ref)); await writer.close();
      }
    }
    await db.recursiveDelete(db.doc(`rateLimits/${target}`));
    await db.recursiveDelete(db.doc(`accounts/${target}`));
    await db.doc(`profiles/${target}`).delete();
    await db.doc(`betaInvites/${target}`).delete();
    try { await auth.deleteUser(target); } catch (e) { if ((e as { code?: string }).code !== "auth/user-not-found") throw e; }
    await db.runTransaction(async tx => {
      const job = await tx.get(ref);
      if (job.get("owner") === owner) tx.update(ref, { status: "complete", completedAt: now(), updatedAt: now(), owner: FieldValue.delete(), leaseExpiresAt: FieldValue.delete(), nextAttemptAt: FieldValue.delete(), error: FieldValue.delete() });
    });
    return (await ref.get()).get("status") === "complete";
  } catch {
    await db.runTransaction(async tx => {
      const job = await tx.get(ref);
      if (job.get("owner") === owner && job.get("status") !== "complete") {
        const delay = Math.min(300_000, 10_000 * 2 ** Math.min(5, Math.max(0, Number(job.get("attempts") || 1) - 1)));
        tx.update(ref, { status: "error", error: "Cancellazione incompleta; verrà ritentata.", nextAttemptAt: Timestamp.fromMillis(Date.now() + delay), owner: FieldValue.delete(), leaseExpiresAt: FieldValue.delete(), updatedAt: now() });
      }
    });
    throw new Error("Deletion job requires retry");
  } finally { clearInterval(heartbeat); }
}
