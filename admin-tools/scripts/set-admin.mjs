#!/usr/bin/env node
/** Run locally with trusted ADC credentials, NEVER import in the browser. */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { guardProject, matchingConsented } from './trusted-project.mjs';
const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
const project = args.includes('--project') ? option('--project') : '';
const email = args.includes('--email') ? option('--email') : '';
const emulator = args.includes('--emulator');
const revoke = args.includes('--revoke');
if (!project || !email || email.startsWith('--')) throw new Error('Uso: npm run admin -- --project ID --email EMAIL [--revoke] [--emulator]');
guardProject(project, emulator);
initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
const auth = getAuth(); const db = getFirestore();
const user = await auth.getUserByEmail(email);
if (!revoke && (user.disabled || !user.emailVerified)) throw new Error('Serve un account esistente, attivo e con email verificata.');
const ref = db.doc(`accounts/${user.uid}`);
const refusal = await db.runTransaction(async tx => {
  const [old, invite, deletion, profile] = await tx.getAll(ref, db.doc(`betaInvites/${user.uid}`), db.doc(`deletionJobs/${user.uid}`), db.doc(`profiles/${user.uid}`));
  if (deletion.exists || old.get('status') === 'deleting') return 'Account in eliminazione.';
  if (!revoke && (invite.get('active') !== true || old.get('status') === 'blocked')) return 'Serve un invito attivo per un account disponibile.';
  if (!old.exists && revoke) return 'Account non inizializzato.';
  const canMatch = user.emailVerified && !user.disabled && old.get('profileComplete') === true && matchingConsented(old.data());
  const status = !revoke || canMatch ? 'active' : 'pending';
  const nextStatus = old.get('status') === 'blocked' ? 'blocked' : status;
  const now = FieldValue.serverTimestamp();
  tx.set(ref, {
    schemaVersion: 2, email: user.email, emailLower: user.email.toLowerCase(), emailVerified: user.emailVerified, role: revoke ? 'user' : 'admin', status: nextStatus,
    profileComplete: old.get('profileComplete') || false,
    preferences: old.get('preferences') || { ageMin: 18, ageMax: 99, city: '', gender: 'Tutti', intentions: [], visible: true },
    createdAt: old.get('createdAt') || now, updatedAt: now,
  }, { merge: true });
  const visible = Boolean(canMatch && nextStatus === 'active' && invite.get('active') === true && old.get('preferences.visible') === true);
  if (profile.exists && (profile.get('status') !== nextStatus || profile.get('visible') !== visible)) {
    tx.update(profile.ref, { status: nextStatus, visible, updatedAt: now });
  }
  tx.create(db.collection('adminAudit').doc(), { actorUid: 'trusted-cli', targetUid: user.uid, action: revoke ? 'revoke-admin' : 'grant-admin', createdAt: now });
});
if (refusal) throw new Error(refusal);
const claims = { ...(await auth.getUser(user.uid)).customClaims };
if (revoke) delete claims.admin; else claims.admin = true;
await auth.setCustomUserClaims(user.uid, claims);
console.log(`Ruolo ${revoke ? 'utente' : 'admin'} assegnato all’UID ${user.uid}. Esci e accedi di nuovo nell’app.`);
