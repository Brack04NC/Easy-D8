import { randomUUID } from 'node:crypto';
import { link, lstat, open, readFile, realpath, unlink } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { privacyRequestResolved } from '../lib/privacy.js';
import { guardProject, validUid } from './trusted-project.mjs';

const actions = ['register', 'confirm-generated', 'reset-processing', 'delivered', 'close'];
const { values } = parseArgs({ options: {
  project: { type: 'string' }, uid: { type: 'string' }, output: { type: 'string' },
  emulator: { type: 'boolean' }, apply: { type: 'boolean' }, resolution: { type: 'string' },
  ...Object.fromEntries(actions.map(action => [action, { type: 'boolean' }])),
} });
const { project, uid, output, emulator, apply, resolution } = values;
const flags = actions.filter(action => values[action]);
const action = flags[0] ?? 'generate';
const needsOutput = action === 'generate' || action === 'confirm-generated';
if (!uid || !validUid.test(uid) || flags.length > 1 ||
    (needsOutput ? !output || !isAbsolute(output) || extname(output) !== '.json' : output !== undefined) ||
    (action === 'close' ? !['withdrawn', 'fulfilled-outside'].includes(resolution) : resolution !== undefined)) {
  throw new Error('Indica --uid UID e una sola azione. Generazione e --confirm-generated richiedono --output con percorso assoluto .json. --close richiede --resolution withdrawn oppure fulfilled-outside.');
}
guardProject(project, emulator);
let outputPath;
if (needsOutput) {
  const checkout = await realpath(fileURLToPath(new URL('../..', import.meta.url)));
  const outputDirectory = await realpath(dirname(output));
  const destination = relative(checkout, outputDirectory);
  if (!destination.startsWith(`..${sep}`) && destination !== '..' && !isAbsolute(destination)) {
    throw new Error('Scegli una cartella privata fuori dal repository.');
  }
  outputPath = join(outputDirectory, basename(output));
}

const app = initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
const db = getFirestore(app);
const auth = getAuth(app);
const request = db.doc(`privacyRequests/${uid}`);
const deletion = db.doc(`deletionJobs/${uid}`);
const now = () => FieldValue.serverTimestamp();
class OperatorError extends Error {}

function ownFields(data, names) {
  return Object.fromEntries(names.flatMap(name => {
    const value = data?.[name];
    if (value instanceof Timestamp) return [[name, value.toDate().toISOString()]];
    if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' || value === null) return [[name, value]];
    if (Array.isArray(value) && value.every(item => typeof item === 'string')) return [[name, value]];
    return [];
  }));
}

async function userExport(generationId) {
  const [user, accountDoc, profileDoc, inviteDoc, matches, receipts] = await Promise.all([
    auth.getUser(uid), db.doc(`accounts/${uid}`).get(), db.doc(`profiles/${uid}`).get(),
    db.doc(`betaInvites/${uid}`).get(), db.collection('matches').where('members', 'array-contains', uid).get(),
    db.collection('reportReceipts').where('fromUid', '==', uid).select('caseReference', 'status').get(),
  ]);
  const account = accountDoc.data();
  const authoredChat = [];
  for (const match of matches.docs) {
    const entries = await match.ref.collection('messages').where('senderUid', '==', uid).get();
    const messages = entries.docs.map(doc => ownFields(doc.data(), ['createdAt', 'text']));
    if (messages.length) authoredChat.push(messages.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))));
  }
  return {
    schemaVersion: 1,
    generationId,
    generatedAt: new Date().toISOString(),
    identity: { uid, ...ownFields(user, ['email', 'emailVerified', 'disabled']), ...ownFields(user.metadata, ['creationTime', 'lastSignInTime']) },
    account: ownFields(account, ['role', 'status', 'profileComplete', 'birthDate', 'communityVersion', 'communityAcceptedAt', 'createdAt', 'updatedAt']),
    preferences: ownFields(account?.preferences, ['ageMin', 'ageMax', 'gender', 'city', 'intentions', 'visible']),
    matchingConsent: ownFields(account?.matchingConsent, ['version', 'acceptedAt', 'withdrawnAt']),
    profile: ownFields(profileDoc.data(), ['name', 'age', 'bio', 'city', 'gender', 'intentions', 'avatarId', 'visible', 'verified', 'status', 'createdAt', 'updatedAt']),
    betaInvite: ownFields(inviteDoc.data(), ['active', 'createdAt', 'updatedAt']),
    reportReceipts: receipts.docs.map(receipt => ownFields(receipt.data(), ['caseReference', 'status'])),
    authoredChat,
  };
}

async function writePrivateFile(data) {
  const stage = join(dirname(outputPath), `.${basename(outputPath)}.${data.generationId}.partial`);
  const file = await open(stage, 'wx', 0o600);
  try {
    await file.writeFile(`${JSON.stringify(data, null, 2)}\n`, 'utf8');
    await file.sync();
    await file.close();
    await link(stage, outputPath);
  } finally {
    await file.close().catch(() => {});
    await unlink(stage).catch(error => {
      if (error.code !== 'ENOENT') console.error('Controlla nella cartella privata se rimane un file di lavoro .partial.');
    });
  }
}

function stateAllows(data, job) {
  const status = data?.status;
  const deletionNotStarted = !job || job.status === 'queued';
  if (action === 'register') return deletionNotStarted && (!data || privacyRequestResolved(data));
  if (action === 'generate') return status === 'open' && deletionNotStarted;
  if (action === 'confirm-generated' || action === 'reset-processing') return status === 'processing';
  const legacy = status === 'complete' && !privacyRequestResolved(data);
  if (action === 'delivered') return status === 'generated' || legacy;
  return ['open', 'generated'].includes(status) || legacy;
}

async function finishGeneration(generationId) {
  const finalized = await db.runTransaction(async tx => {
    const current = await tx.get(request);
    if (current.get('status') !== 'processing' || current.get('generationId') !== generationId) return false;
    tx.set(request, { status: 'generated', createdAt: current.get('createdAt'), generatedAt: now(), updatedAt: now() });
    return true;
  });
  if (!finalized) throw new OperatorError('La prenotazione corrente non corrisponde al file.');
}

async function generate() {
  const generationId = randomUUID();
  const reserved = await db.runTransaction(async tx => {
    const [current, job] = await tx.getAll(request, deletion);
    if (!stateAllows(current.data(), job.data())) return false;
    tx.update(request, { status: 'processing', generationId, processingAt: now(), updatedAt: now() });
    return true;
  });
  if (!reserved) throw new OperatorError('La richiesta non è disponibile per la generazione.');
  let published = false;
  try {
    await writePrivateFile(await userExport(generationId));
    published = true;
    await finishGeneration(generationId);
  } catch (error) {
    if (published) {
      throw new OperatorError('File locale già scritto. Verifica lo stato e usa --confirm-generated con lo stesso file se ancora in preparazione.');
    }
    await db.runTransaction(async tx => {
      const current = await tx.get(request);
      if (current.get('status') === 'processing' && current.get('generationId') === generationId) {
        tx.set(request, { status: 'open', createdAt: current.get('createdAt'), updatedAt: now() });
      }
    }).catch(() => { console.error('Controlla lo stato prima di riprovare. La prenotazione potrebbe richiedere recupero manuale.'); });
    throw error;
  }
}

async function confirmGenerated() {
  const file = await lstat(outputPath);
  if (!file.isFile() || (process.platform !== 'win32' && (file.mode & 0o077) !== 0)) {
    throw new OperatorError('Usa un file regolare con accesso privato.');
  }
  const data = JSON.parse(await readFile(outputPath, 'utf8'));
  if (data.schemaVersion !== 1 || data.identity?.uid !== uid || typeof data.generationId !== 'string') {
    throw new OperatorError('Il file non corrisponde alla richiesta da recuperare.');
  }
  await finishGeneration(data.generationId);
}

async function updateRequest() {
  if (action === 'register') await auth.getUser(uid);
  const updated = await db.runTransaction(async tx => {
    const [current, job] = await tx.getAll(request, deletion);
    if (!stateAllows(current.data(), job.data())) return false;
    const updatedAt = now();
    const createdAt = current.get('createdAt') ?? updatedAt;
    if (action === 'register' || action === 'reset-processing') {
      tx.set(request, { status: 'open', createdAt: action === 'register' ? updatedAt : createdAt, updatedAt });
    } else if (action === 'delivered') {
      const generatedAt = current.get('generatedAt') ?? current.get('completedAt');
      tx.set(request, { status: 'complete', createdAt, updatedAt, deliveredAt: updatedAt, ...(generatedAt ? { generatedAt } : {}) });
    } else {
      tx.set(request, { status: 'closed', createdAt, updatedAt, closedAt: updatedAt, resolution });
    }
    return true;
  });
  if (!updated) throw new OperatorError('Lo stato corrente non consente questa azione.');
}

const actionLabels = {
  generate: 'Preparazione del file locale', register: 'Registrazione della richiesta verificata',
  'confirm-generated': 'Conferma del file locale già generato', 'reset-processing': 'Ripristino della richiesta in preparazione',
  delivered: 'Conferma della consegna', close: 'Chiusura della richiesta',
};
const actionResults = {
  register: 'Richiesta verificata registrata.',
  'reset-processing': 'Richiesta riaperta.',
  delivered: 'Consegna registrata.',
  close: 'Richiesta chiusa.',
};
try {
  if (!apply) {
    const [current, job] = await db.getAll(request, deletion);
    if (!stateAllows(current.data(), job.data())) throw new OperatorError('Lo stato corrente non consente questa azione.');
    console.log(`Anteprima. ${actionLabels[action]}. Aggiungi --apply per proseguire.`);
  } else {
    if (action === 'generate') await generate();
    else if (action === 'confirm-generated') await confirmGenerated();
    else await updateRequest();
    if (needsOutput) console.log('File locale generato. La richiesta resta in attesa di consegna sicura.');
    else console.log(actionResults[action]);
  }
} catch (error) {
  if (error.code === 'EEXIST') console.error('Il file di destinazione esiste già. Scegli un nome nuovo.');
  else if (error instanceof OperatorError) console.error(error.message);
  else console.error('Azione non riuscita. Controlla autorizzazioni, stato e destinazione.');
  process.exitCode = 1;
} finally { await db.terminate(); await deleteApp(app); }
