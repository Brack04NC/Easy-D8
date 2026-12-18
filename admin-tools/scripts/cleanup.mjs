import { parseArgs } from 'node:util';
import { guardProject, validUid } from './trusted-project.mjs';

const { values } = parseArgs({ options: {
  project: { type: 'string' }, target: { type: 'string' }, all: { type: 'boolean' },
  emulator: { type: 'boolean' }, apply: { type: 'boolean' },
} });
const { project, target, all, emulator, apply } = values;
if (all ? target !== undefined : !validUid.test(target ?? '')) {
  throw new Error('Indica un solo selettore, --target UID oppure --all.');
}

guardProject(project, emulator);
process.env.GOOGLE_CLOUD_PROJECT = project;
const { db, firebaseApp } = await import('../lib/firebase.js');
const { deleteApp } = await import('firebase-admin/app');
const { processDeletion } = await import('../lib/deletion.js');
const outcomes = {
  complete: { outcome: 'completed', message: 'Eliminazione completata.' },
  busy: { outcome: 'deferred', message: 'Job già in esecuzione o non disponibile. Riprova dopo la scadenza del lease.' },
  'waiting-export': { outcome: 'deferred', message: 'Eliminazione in attesa. Gestisci la richiesta di esportazione prima di riprovare.' },
  'admin-account': { outcome: 'failed', message: 'Gli amministratori non possono essere cancellati dalla coda.' },
  'account-not-deleting': { outcome: 'failed', message: 'La richiesta non corrisponde a un account in eliminazione.' },
};
try {
  let jobs;
  if (all) jobs = (await db.collection('deletionJobs').where('status', 'in', ['queued', 'processing', 'error']).limit(100).get()).docs;
  else {
    const job = await db.doc(`deletionJobs/${target}`).get(); jobs = job.exists ? [job] : [];
  }
  const summary = { completed: 0, deferred: 0, failed: 0 };
  if (!jobs.length) console.log('Nessuna richiesta di eliminazione trovata.');
  for (const job of jobs) {
    console.log(`UID ${job.id}: ${job.get('status')}`);
    if (!apply) continue;
    try {
      const status = await processDeletion(job.id, { ignoreBackoff: true });
      const { outcome, message } = outcomes[status];
      summary[outcome]++;
      if (outcome === 'failed') console.error(message);
      else console.log(message);
      if (outcome === 'failed' || status === 'waiting-export') process.exitCode = 1;
    } catch {
      summary.failed++;
      console.error('Eliminazione incompleta. Correggi connessione/permessi e ripeti il comando.');
      process.exitCode = 1;
    }
  }
  if (all && apply) console.log(`Riepilogo. Completati ${summary.completed}, rinviati ${summary.deferred}, da verificare ${summary.failed}.`);
  if (!apply) console.log('Anteprima: nessun dato modificato. Aggiungi --apply per completare le richieste confermate nel pannello.');
  if (jobs.length === 100) console.log('Esaminati al massimo 100 job. Ripeti il comando per le richieste successive.');
} finally { await db.terminate(); await deleteApp(firebaseApp); }
