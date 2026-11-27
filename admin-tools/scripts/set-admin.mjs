#!/usr/bin/env node
/** Run locally with trusted ADC credentials, NEVER import in the browser. */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
const project = args.includes('--project') ? option('--project') : '';
const email = args.includes('--email') ? option('--email') : '';
const emulator = args.includes('--emulator');
const revoke = args.includes('--revoke');
const serverEnvironment = fileURLToPath(new URL('../.env.admin', import.meta.url));
if (!emulator && existsSync(serverEnvironment)) process.loadEnvFile(serverEnvironment);
if (!project || !email || email.startsWith('--')) throw new Error('Uso: npm run admin -- --project ID --email EMAIL [--revoke] [--emulator]');
if (emulator) {
  if (project !== 'demo-easy-d8') throw new Error('Gli emulatori di questo script usano solo demo-easy-d8.');
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'; process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180';
} else if (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST || (process.env.GOOGLE_CLOUD_PROJECT && process.env.GOOGLE_CLOUD_PROJECT !== project)) throw new Error('Rimuovi le variabili degli emulatori o passa --emulator.');
initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
const auth = getAuth(); const db = getFirestore();
const user = await auth.getUserByEmail(email);
if (user.disabled || !user.emailVerified) throw new Error('Serve un account esistente, attivo e con email verificata.');
const ref = db.doc(`accounts/${user.uid}`);
await db.runTransaction(async tx => {
  const old = await tx.get(ref);
  if (['blocked', 'deleting'].includes(old.get('status'))) throw new Error('Account non disponibile.');
  if (!old.exists && revoke) throw new Error('Account non inizializzato.');
  tx.set(ref, {
    schemaVersion: 2, email: user.email, emailLower: user.email.toLowerCase(), emailVerified: user.emailVerified, role: revoke ? 'user' : 'admin', status: revoke && !old.get('profileComplete') ? 'pending' : 'active',
    profileComplete: old.get('profileComplete') || false,
    preferences: old.get('preferences') || { ageMin: 18, ageMax: 99, city: '', gender: 'Tutti', intentions: [], visible: true },
    createdAt: old.get('createdAt') || FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  tx.create(db.collection('adminAudit').doc(), { actorUid: 'trusted-cli', targetUid: user.uid, action: revoke ? 'revoke-admin' : 'grant-admin', reason: 'Assegnazione esplicita da CLI fidata', createdAt: FieldValue.serverTimestamp() });
});
const claims = { ...user.customClaims };
if (revoke) delete claims.admin; else claims.admin = true;
await auth.setCustomUserClaims(user.uid, claims);
console.log(`Ruolo ${revoke ? 'utente' : 'admin'} assegnato all’UID ${user.uid}. Esci e accedi di nuovo nell’app.`);
