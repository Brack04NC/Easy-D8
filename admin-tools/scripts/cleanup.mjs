import { guardProject } from './trusted-project.mjs';
const args = process.argv.slice(2);
const value = key => args.includes(key) ? args[args.indexOf(key) + 1] : '';
const project = value('--project'); const emulator = args.includes('--emulator');
guardProject(project, emulator);
process.env.GOOGLE_CLOUD_PROJECT = project;
const { db, firebaseApp } = await import('../lib/firebase.js');
const { deleteApp } = await import('firebase-admin/app');
const { processDeletion } = await import('../lib/deletion.js');
try {
  let jobs;
  if (args.includes('--all')) jobs = (await db.collection('deletionJobs').where('status', 'in', ['queued', 'processing', 'error']).limit(100).get()).docs;
  else {
    const target = value('--target'); if (!target || !/^[A-Za-z0-9_-]{1,128}$/.test(target)) throw new Error('Indica --target UID oppure --all.');
    const job = await db.doc(`deletionJobs/${target}`).get(); jobs = job.exists ? [job] : [];
  }
  if (!jobs.length) console.log('Nessuna richiesta di eliminazione trovata.');
  for (const job of jobs) {
    console.log(`UID ${job.id}: ${job.get('status')}`);
    if (!args.includes('--apply')) continue;
    const targetAccount = await db.doc(`accounts/${job.id}`).get();
    if (targetAccount.get('role') === 'admin') throw new Error('Gli amministratori non possono essere cancellati dalla coda.');
    if (targetAccount.exists && targetAccount.get('status') !== 'deleting') throw new Error('La richiesta non corrisponde a un account in eliminazione.');
    try {
      const status = await processDeletion(job.id, { ignoreBackoff: true });
      const message = {
        complete: 'Eliminazione completata.',
        busy: 'Job già in esecuzione; riprova dopo la scadenza del lease.',
        'waiting-export': 'Eliminazione in attesa. Gestisci la richiesta di esportazione prima di riprovare.',
      };
      console.log(message[status]);
      if (status === 'waiting-export') process.exitCode = 1;
    }
    catch { console.error('Eliminazione incompleta. Correggi connessione/permessi e ripeti il comando.'); process.exitCode = 1; }
  }
  if (!args.includes('--apply')) console.log('Anteprima: nessun dato modificato. Aggiungi --apply per completare le richieste confermate nel pannello.');
  if (jobs.length === 100) console.log('Esaminati al massimo 100 job. Ripeti il comando per le richieste successive.');
} finally { await db.terminate(); await deleteApp(firebaseApp); }
