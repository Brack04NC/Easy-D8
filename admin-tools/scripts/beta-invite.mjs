import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const demoProject = 'demo-easy-d8';
const emulatorHosts = {
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180',
};
const validUid = /^[A-Za-z0-9_-]{1,128}$/;
const { values } = parseArgs({ options: {
  project: { type: 'string' },
  email: { type: 'string' },
  uid: { type: 'string' },
  emulator: { type: 'boolean' },
  revoke: { type: 'boolean' },
  apply: { type: 'boolean' },
} });
const { apply, emulator, project, revoke, uid } = values;
const email = values.email?.trim();
if (!project || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
    (!email && !uid) || (values.email !== undefined && (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
    (uid !== undefined && (!revoke || values.email !== undefined || !validUid.test(uid)))) {
  throw new Error('Uso: npm run beta:invite -- --project ID --email EMAIL [--revoke] [--emulator] [--apply]. Per revocare, puoi indicare --uid UID al posto di --email.');
}

if (emulator) {
  if (project !== demoProject) throw new Error(`Gli emulatori di questo script usano solo ${demoProject}.`);
  for (const [name, fallback] of Object.entries(emulatorHosts)) {
    const host = process.env[name] || fallback;
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error(`L’emulatore ${name} deve essere locale.`);
    process.env[name] = host;
  }
} else {
  if (project === demoProject) throw new Error('Per il progetto demo serve --emulator.');
  const envFile = fileURLToPath(new URL('../.env.admin', import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (Object.keys(emulatorHosts).some(name => process.env[name])) throw new Error('Rimuovi le variabili degli emulatori o usa --emulator.');
  if (process.env.GOOGLE_CLOUD_PROJECT !== project || (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== project)) {
    throw new Error('Imposta GOOGLE_CLOUD_PROJECT in .env.admin o nella shell affinché corrisponda a --project.');
  }
}

if (!apply) {
  console.log(`Anteprima per ${project}. Aggiungi --apply per ${revoke ? 'revocare' : 'attivare'} l’invito.`);
} else {
  const app = initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
  const auth = getAuth(app);
  const db = getFirestore(app);

  async function findUser() {
    try { return await auth.getUserByEmail(email); }
    catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
    if (revoke) return undefined;
    try { return await auth.createUser({ email }); }
    catch (error) {
      if (error.code !== 'auth/email-already-exists') throw error;
      return auth.getUserByEmail(email);
    }
  }

  let inviteSaved = false;
  try {
    const user = uid ? undefined : await findUser();
    const target = uid || user?.uid;
    if (!target) {
      console.log('Nessun account trovato. Per revocare un eventuale invito residuo usa --uid con l’UID originale.');
    } else if (!validUid.test(target) || (!revoke && user.disabled)) {
      throw new Error('Account non disponibile.');
    } else {
      const ref = db.doc(`betaInvites/${target}`);
      const profileRef = db.doc(`profiles/${target}`);
      await db.runTransaction(async tx => {
        const [invite, profile] = await tx.getAll(ref, profileRef);
        if (revoke) {
          if (invite.get('active') === true) tx.update(ref, { active: false, updatedAt: FieldValue.serverTimestamp() });
          if (profile.exists && profile.get('visible') !== false) {
            tx.update(profileRef, { visible: false, updatedAt: FieldValue.serverTimestamp() });
          }
          return;
        }
        const [account, deletion] = await tx.getAll(db.doc(`accounts/${target}`), db.doc(`deletionJobs/${target}`));
        if (deletion.exists || account.get('status') === 'deleting') throw new Error('Account non disponibile.');
        if (invite.get('active') !== true) tx.set(ref, {
          active: true,
          ...(invite.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        const visible = account.get('status') === 'active' && account.get('preferences.visible') === true;
        if (profile.exists && profile.get('visible') !== visible) {
          tx.update(profileRef, { visible, updatedAt: FieldValue.serverTimestamp() });
        }
      });
      inviteSaved = true;
      if (revoke) {
        console.log(`Invito inattivo per UID ${target}.`);
      } else {
        const verificationLink = user.emailVerified ? undefined : await auth.generateEmailVerificationLink(user.email);
        const passwordLink = await auth.generatePasswordResetLink(user.email);
        console.log(`Invito attivo per UID ${target}. Condividi i link privati solo con la persona invitata.`);
        if (verificationLink) console.log(`Verifica email: ${verificationLink}`);
        console.log(`Imposta o reimposta la password: ${passwordLink}`);
      }
    }
  } catch (error) {
    const detail = error.message === 'Account non disponibile.' ? error.message : `Operazione non riuscita (${error.code || 'errore sconosciuto'}).`;
    console.error(inviteSaved ? `Invito salvato, generazione dei link incompleta. ${detail} Ripeti il comando per ottenere nuovi link.` : detail);
    process.exitCode = 1;
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
}
