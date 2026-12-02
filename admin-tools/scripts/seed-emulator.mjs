/** Local fixtures ONLY. No production admin password is included in this project. */
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { activeInvites, betaCapacity, discoverySlots, guardProject, syncDirectory } from './trusted-project.mjs';
if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== 'demo-easy-d8') throw new Error('Fixture disponibili solo per demo-easy-d8.');
process.env.GCLOUD_PROJECT = 'demo-easy-d8';
guardProject('demo-easy-d8', true);
const app = initializeApp({ projectId: 'demo-easy-d8' }); const auth = getAuth(app); const db = getFirestore(app);
const password = 'EasyD8-Local-Test-2026!';
const today = new Date();
const age = today.getUTCFullYear() - 1996 - (today.getUTCMonth() < 3 || (today.getUTCMonth() === 3 && today.getUTCDate() < 20) ? 1 : 0);
try {
  for (const [id, name, role] of [['admin', 'Admin TEST', 'admin'], ['alice', 'Alice TEST', 'user'], ['bob', 'Bob TEST', 'user']]) {
    const uid = `emulator-${id}`; const email = `${id}@example.test`;
    if ((await db.doc(`deletionJobs/${uid}`).get()).exists) throw new Error('Una fixture è stata eliminata. Riavvia gli emulatori senza importare dati precedenti.');
    try { await auth.createUser({ uid, email, password, emailVerified: true }); }
    catch (error) { if (error.code !== 'auth/uid-already-exists' && error.code !== 'auth/email-already-exists') throw error; }
    if (role === 'admin') await auth.setCustomUserClaims(uid, { admin: true });
    await db.runTransaction(async tx => {
      const directory = await tx.get(db.doc('betaDirectory/current'));
      const uids = new Set((await tx.get(activeInvites(db))).docs.map(doc => doc.id));
      const slots = await tx.get(discoverySlots(db));
      uids.add(uid);
      if (uids.size > betaCapacity) throw new Error('Capienza beta esaurita negli emulatori.');
      syncDirectory(tx, directory, slots, uids, true);
      const now = FieldValue.serverTimestamp();
      tx.set(db.doc(`betaInvites/${uid}`), { active: true, createdAt: now, updatedAt: now });
      tx.set(db.doc(`accounts/${uid}`), { schemaVersion: 2, email, emailLower: email, emailVerified: true, role, status: 'active', profileComplete: role !== 'admin', ...(role === 'user' ? { birthDate: Timestamp.fromDate(new Date('1996-04-20T00:00:00Z')), communityAcceptedAt: now, communityVersion: '2', matchingConsent: { version: '1', acceptedAt: now, withdrawnAt: null } } : {}), preferences: { ageMin: 18, ageMax: 99, gender: 'Tutti', city: '', intentions: [], visible: true }, createdAt: now, updatedAt: now });
      if (role === 'user') tx.set(db.doc(`profiles/${uid}`), { schemaVersion: 3, name, age, bio: 'Account fittizio per test locali.', city: 'Milano', gender: 'Non binario', intentions: ['Solo se c’è intesa'], avatarId: 'violet', visible: true, verified: false, status: 'active', createdAt: now, updatedAt: now });
    });
  }
  console.log('Fixture create SOLO negli emulatori. Account: admin@example.test, alice@example.test, bob@example.test. Password: EasyD8-Local-Test-2026!');
} finally { await db.terminate(); await deleteApp(app); }
