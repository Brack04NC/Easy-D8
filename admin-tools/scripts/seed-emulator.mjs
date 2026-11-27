/** Local fixtures ONLY. No production admin password is included in this project. */
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== 'demo-easy-d8') throw new Error('Fixture disponibili solo per demo-easy-d8.');
process.env.GCLOUD_PROJECT = 'demo-easy-d8';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180';
const app = initializeApp({ projectId: 'demo-easy-d8' }); const auth = getAuth(app); const db = getFirestore(app);
const password = 'EasyD8-Local-Test-2026!';
try {
  for (const [id, name, role] of [['admin', 'Admin TEST', 'admin'], ['alice', 'Alice TEST', 'user'], ['bob', 'Bob TEST', 'user']]) {
    const uid = `emulator-${id}`; const email = `${id}@example.test`;
    if ((await db.doc(`deletionJobs/${uid}`).get()).exists) throw new Error('Una fixture è stata eliminata. Riavvia gli emulatori senza importare dati precedenti.');
    try { await auth.createUser({ uid, email, password, emailVerified: true }); }
    catch (error) { if (error.code !== 'auth/uid-already-exists' && error.code !== 'auth/email-already-exists') throw error; }
    if (role === 'admin') await auth.setCustomUserClaims(uid, { admin: true });
    await db.doc(`betaInvites/${uid}`).set({ active: true, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    await db.doc(`accounts/${uid}`).set({ schemaVersion: 2, email, emailLower: email, emailVerified: true, role, status: 'active', profileComplete: role !== 'admin', ...(role === 'user' ? { birthDate: Timestamp.fromDate(new Date('1996-04-20T00:00:00Z')), communityAcceptedAt: FieldValue.serverTimestamp(), communityVersion: '1' } : {}), preferences: { ageMin: 18, ageMax: 99, gender: 'Tutti', city: '', intentions: [], visible: true }, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    if (role === 'user') await db.doc(`profiles/${uid}`).set({ name, age: 30, bio: 'Account fittizio per test locali.', city: 'Milano', gender: 'Non binario', intentions: ['Solo se c’è intesa'], imageUrl: '', visible: true, verified: false, status: 'active', createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  }
  console.log('Fixture create SOLO negli emulatori. Account: admin@example.test, alice@example.test, bob@example.test. Password: EasyD8-Local-Test-2026!');
} finally { await db.terminate(); await deleteApp(app); }
