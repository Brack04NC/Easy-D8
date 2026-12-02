import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';
import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { guardProject } from './trusted-project.mjs';

const { values } = parseArgs({ options: {
  project: { type: 'string' }, 'report-id': { type: 'string' }, 'hold-id': { type: 'string' },
  review: { type: 'string' }, 'note-file': { type: 'string' }, release: { type: 'boolean' },
  emulator: { type: 'boolean' }, apply: { type: 'boolean' },
} });
const { project, emulator, apply, release, review, 'report-id': reportId, 'hold-id': holdId, 'note-file': notePath } = values;
const reportKey = /^[A-Za-z0-9_~-]{1,512}$/;
if ((reportId === undefined) === (holdId === undefined) || (reportId !== undefined && !reportKey.test(reportId)) ||
    (holdId !== undefined && !/^[a-f0-9]{64}$/.test(holdId)) ||
    (release ? review !== undefined || notePath !== undefined : !review || !notePath || !isAbsolute(notePath))) {
  throw new Error('Indica --report-id ID oppure --hold-id HASH e usa --review AAAA-MM-GG --note-file PERCORSO_ASSOLUTO oppure --release.');
}
guardProject(project, emulator);
const key = holdId ?? createHash('sha256').update(reportId).digest('hex');
let reviewAt;
let note;
if (!release) {
  const date = new Date(`${review}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(review) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== review || review <= new Date().toISOString().slice(0, 10)) {
    throw new Error('Indica una data di riesame futura.');
  }
  reviewAt = Timestamp.fromDate(date);
  if (apply) {
    const source = await stat(notePath);
    if (!source.isFile() || source.size > 2000) throw new Error('Usa un file di testo regolare fino a 2000 byte.');
    note = (await readFile(notePath, 'utf8')).trim();
    if (!note || Buffer.byteLength(note) > 2000) throw new Error('Usa una nota essenziale già verificata.');
  }
}

const app = initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
const db = getFirestore(app);
try {
  const ref = db.doc(`caseHolds/${key}`);
  if (!apply) {
    const present = (await ref.get()).exists;
    console.log(`Anteprima ${release ? 'rimozione' : 'registrazione o riesame'} per conservazione ${key}. ${present ? 'Conservazione presente.' : 'Conservazione assente.'} Aggiungi --apply per proseguire.`);
  } else {
    await db.runTransaction(async tx => {
      const existing = await tx.get(ref);
      if (release) {
        if (existing.exists) tx.delete(ref);
        return;
      }
      if (!existing.exists && (!reportId || !(await tx.get(db.doc(`reports/${reportId}`))).exists)) {
        throw new Error('Serve la segnalazione originale per registrare una nuova conservazione.');
      }
      if (existing.get('note') === note && existing.get('reviewAt')?.isEqual(reviewAt)) return;
      const now = FieldValue.serverTimestamp();
      tx.set(ref, { note, reviewAt, createdAt: existing.get('createdAt') ?? now, updatedAt: now });
    });
    console.log(`Conservazione ${release ? 'rimossa' : 'registrata'} per riferimento ${key}.`);
  }
} finally { await db.terminate(); await deleteApp(app); }
