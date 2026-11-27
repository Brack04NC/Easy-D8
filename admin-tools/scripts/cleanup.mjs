import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const args = process.argv.slice(2);
const value = key => args.includes(key) ? args[args.indexOf(key) + 1] : '';
const project = value('--project'); const emulator = args.includes('--emulator');
const envFile = fileURLToPath(new URL('../.env.admin', import.meta.url));
if (!emulator && existsSync(envFile)) process.loadEnvFile(envFile);
if (!project || project.startsWith('--')) throw new Error('Indica --project ID e --target UID oppure --all; aggiungi --apply per eseguire le cancellazioni.');
if (emulator) {
  if (project !== 'demo-easy-d8') throw new Error('Emulatori limitati a demo-easy-d8.');
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'; process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180';
} else if (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Rimuovi le variabili emulatori o usa --emulator.');
if (!emulator && process.env.GOOGLE_CLOUD_PROJECT && process.env.GOOGLE_CLOUD_PROJECT !== project) throw new Error('Il progetto richiesto differisce da .env.admin.');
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
    try { console.log(await processDeletion(job.id, { ignoreBackoff: true }) ? 'Eliminazione completata.' : 'Job già in esecuzione; riprova dopo la scadenza del lease.'); }
    catch { console.error('Eliminazione incompleta. Correggi connessione/permessi e ripeti il comando.'); process.exitCode = 1; }
  }
  if (!args.includes('--apply')) console.log('Anteprima: nessun dato modificato. Aggiungi --apply per completare le richieste confermate nel pannello.');
  if (jobs.length === 100) console.log('Esaminati al massimo 100 job. Ripeti il comando per le richieste successive.');
} finally { await db.terminate(); await deleteApp(firebaseApp); }
