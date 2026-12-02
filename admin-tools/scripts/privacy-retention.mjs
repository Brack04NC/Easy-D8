import { parseArgs } from 'node:util';
import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { deleteReport, privacyRequestResolved } from '../lib/privacy.js';
import { guardProject } from './trusted-project.mjs';

const { values } = parseArgs({ options: {
  project: { type: 'string' }, emulator: { type: 'boolean' }, apply: { type: 'boolean' },
  'audit-days': { type: 'string', default: '90' }, 'report-days': { type: 'string', default: '90' },
  'privacy-days': { type: 'string', default: '30' },
} });
const { project, emulator, apply } = values;
guardProject(project, emulator);
const checkedAt = Date.now();
function cutoff(name) {
  const value = values[name];
  const days = Number(value);
  if (!/^\d+$/.test(value) || days < 1 || days > 3650) throw new Error(`Indica un numero di giorni valido per --${name}.`);
  return Timestamp.fromMillis(checkedAt - days * 86_400_000);
}
const auditCutoff = cutoff('audit-days');
const reportCutoff = cutoff('report-days');
const privacyCutoff = cutoff('privacy-days');
const app = initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
const db = getFirestore(app);

function atOrBefore(value, limit) { return value instanceof Timestamp && value.toMillis() <= limit.toMillis(); }
const jobs = db.collection('deletionJobs');
const exports = db.collection('privacyRequests');
const reports = db.collection('reports');
const audit = db.collection('adminAudit');
let skipped = 0;
async function applyUnchanged(write) {
  try { await write(); }
  catch (error) {
    if (![5, 9, 'not-found', 'failed-precondition'].includes(error.code)) throw error;
    skipped++;
  }
}

try {
  const [storedJobs, storedExports, oldReports, storedAudit] = await Promise.all([
    jobs.where('status', '==', 'complete').get(), exports.where('updatedAt', '<=', privacyCutoff).get(),
    reports.where('reviewedAt', '<=', reportCutoff).get(), audit.get(),
  ]);
  const deleteJobs = storedJobs.docs.filter(doc => atOrBefore(doc.get('completedAt'), privacyCutoff));
  const minimizeJobs = storedJobs.docs.filter(doc => !atOrBefore(doc.get('completedAt'), privacyCutoff) &&
    doc.get('completedAt') instanceof Timestamp && Object.keys(doc.data()).some(field => !['status', 'createdAt', 'completedAt'].includes(field)));
  const deleteExports = storedExports.docs.filter(doc => privacyRequestResolved(doc.data()) &&
    atOrBefore(doc.get(doc.get('status') === 'complete' ? 'deliveredAt' : 'closedAt'), privacyCutoff));
  const deleteReports = oldReports.docs.filter(doc => ['resolved', 'dismissed'].includes(doc.get('status')));
  const deleteAudit = storedAudit.docs.filter(doc => atOrBefore(doc.get('createdAt'), auditCutoff));
  const minimizeAudit = storedAudit.docs.filter(doc => !atOrBefore(doc.get('createdAt'), auditCutoff) && 'reason' in doc.data());
  console.log(`Eliminazioni previste: ${deleteJobs.length} job, ${deleteExports.length} richieste, ${deleteReports.length} segnalazioni, ${deleteAudit.length} eventi audit.`);
  console.log(`Riduzione di dati storici: ${minimizeJobs.length} job, ${minimizeAudit.length} eventi audit.`);
  if (apply) {
    for (const doc of [...deleteJobs, ...deleteExports, ...deleteAudit]) {
      await applyUnchanged(() => doc.ref.delete({ lastUpdateTime: doc.updateTime }));
    }
    for (const doc of deleteReports) {
      const removed = await db.runTransaction(async tx => {
        const current = await tx.get(doc.ref);
        if (!current.updateTime?.isEqual(doc.updateTime)) return false;
        await deleteReport(tx, current);
        return true;
      });
      if (!removed) skipped++;
    }
    for (const doc of minimizeJobs) {
      const minimal = { status: 'complete', completedAt: doc.get('completedAt') };
      if (doc.get('createdAt') instanceof Timestamp) minimal.createdAt = doc.get('createdAt');
      const patch = Object.fromEntries(Object.keys(doc.data()).filter(key => !(key in minimal)).map(key => [key, FieldValue.delete()]));
      await applyUnchanged(() => doc.ref.update(patch, { lastUpdateTime: doc.updateTime }));
    }
    for (const doc of minimizeAudit) {
      await applyUnchanged(() => doc.ref.update({ reason: FieldValue.delete() }, { lastUpdateTime: doc.updateTime }));
    }
    console.log('Manutenzione completata. Conservazioni eccezionali separate.');
    if (skipped) console.log(`${skipped} record cambiati in parallelo. Ripeti l’anteprima per riesaminarli.`);
  } else console.log('Anteprima. Usa --apply dopo l’approvazione dei termini e del perimetro da parte del gestore.');
} finally { await db.terminate(); await deleteApp(app); }
