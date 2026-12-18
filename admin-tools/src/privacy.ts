import { Timestamp, type DocumentData, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";

export function privacyRequestResolved(data: DocumentData): boolean {
  return (data.status === "complete" && data.deliveredAt instanceof Timestamp) ||
    (data.status === "closed" && data.closedAt instanceof Timestamp);
}

export async function deleteReport(tx: Transaction, report: DocumentSnapshot): Promise<void> {
  if (!report.exists) return;
  const reference: unknown = report.get("caseReference");
  if (typeof reference === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reference)) {
    const index = await tx.get(report.ref.firestore.doc(`reportReferences/${reference}`));
    if (index.get("reportId") === report.id) tx.delete(index.ref);
  }
  tx.delete(report.ref.firestore.doc(`reportReceipts/${report.id}`));
  tx.delete(report.ref);
}
