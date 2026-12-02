import { parseArgs } from 'node:util';
import { initializeApp, applicationDefault, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { activeInvites, betaCapacity, discoverySlots, guardProject, matchingConsented, syncDirectory } from './trusted-project.mjs';

const { values: { project, emulator, apply } } = parseArgs({ options: {
  project: { type: 'string' }, emulator: { type: 'boolean' }, apply: { type: 'boolean' },
} });
guardProject(project, emulator);
const app = initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
const db = getFirestore(app);
const auth = getAuth(app);
const now = () => FieldValue.serverTimestamp();
const overCapacity = `Trovati più di ${betaCapacity} inviti attivi. Revoca gli inviti in eccesso prima della migrazione.`;
const avatars = ['violet', 'rose', 'blue', 'green'];

function ageAt(birth, today) {
  const date = birth.toDate();
  return today.getUTCFullYear() - date.getUTCFullYear() - (today.getUTCMonth() < date.getUTCMonth() ||
    (today.getUTCMonth() === date.getUTCMonth() && today.getUTCDate() < date.getUTCDate()) ? 1 : 0);
}

try {
  const [accounts, profiles, matches, invites] = await Promise.all([
    db.collection('accounts').get(), db.collection('profiles').get(), db.collection('matches').get(), activeInvites(db).get(),
  ]);
  if (invites.size > betaCapacity) throw new Error(overCapacity);
  const invited = new Set(invites.docs.map(doc => doc.id));
  const accountsByUid = new Map(accounts.docs.map(doc => [doc.id, doc.data()]));
  const profilesByUid = new Map(profiles.docs.map(doc => [doc.id, doc]));
  const accountPlan = new Map();
  const today = new Date();
  for (const account of accounts.docs) {
    const old = account.data();
    if (old.schemaVersion === 2) continue;
    if (old.schemaVersion !== undefined && old.schemaVersion !== 1) throw new Error('Versione account non riconosciuta.');
    const user = await auth.getUser(account.id);
    const profile = profilesByUid.get(account.id);
    let birthDate;
    if (old.birthDate) {
      const date = typeof old.birthDate === 'string' ? new Date(`${old.birthDate}T00:00:00Z`) : old.birthDate.toDate();
      if (!Number.isFinite(date.getTime()) || (typeof old.birthDate === 'string' && date.toISOString().slice(0, 10) !== old.birthDate)) {
        throw new Error('Data di nascita storica da esaminare.');
      }
      birthDate = Timestamp.fromDate(date);
    }
    if (old.profileComplete && (!birthDate || !profile)) throw new Error('Profilo storico incompleto da esaminare.');
    const age = birthDate && ageAt(birthDate, today);
    if (age !== undefined && (age < 18 || age > 99)) throw new Error('Età storica da esaminare.');
    const status = ['blocked', 'deleting'].includes(old.status) ? old.status :
      user.emailVerified && (old.profileComplete || old.role === 'admin') ? 'active' : 'pending';
    const patch = {
      schemaVersion: 2, email: user.email || '', emailLower: (user.email || '').toLowerCase(),
      emailVerified: user.emailVerified, status, updatedAt: now(), ...(birthDate ? { birthDate } : {}),
    };
    accountPlan.set(account.id, { account, patch, age });
    accountsByUid.set(account.id, { ...old, ...patch });
  }
  const profilePlan = new Map();
  for (const profile of profiles.docs) {
    const old = profile.data();
    const account = accountsByUid.get(profile.id);
    const legacy = accountPlan.get(profile.id);
    const visible = invited.has(profile.id) && account?.status === 'active' && account.preferences?.visible === true && matchingConsented(account);
    const patch = {};
    if (old.schemaVersion !== 3) patch.schemaVersion = 3;
    if (!avatars.includes(old.avatarId)) patch.avatarId = 'violet';
    if ('imageUrl' in old) patch.imageUrl = FieldValue.delete();
    if (old.visible !== visible) patch.visible = visible;
    if (legacy && old.status !== legacy.patch.status) patch.status = legacy.patch.status;
    if (legacy?.age !== undefined && old.age !== legacy.age) patch.age = legacy.age;
    if (Object.keys(patch).length) profilePlan.set(profile.id, { profile, patch: { ...patch, updatedAt: now() } });
  }
  const matchPlan = new Map();
  for (const match of matches.docs) {
    const old = match.data();
    const patch = {};
    if (old.schemaVersion !== 3) patch.schemaVersion = 3;
    if ('lastMessage' in old) patch.lastMessage = FieldValue.delete();
    if ('memberProfiles' in old) patch.memberProfiles = FieldValue.delete();
    if (typeof old.lastMessageId !== 'string') patch.lastMessageId = '';
    if (old.status === 'blocked') patch.status = 'active';
    if (Object.keys(patch).length) matchPlan.set(match, patch);
  }
  console.log(`Account da aggiornare: ${accountPlan.size}; profili: ${profilePlan.size}; match: ${matchPlan.size}; inviti attivi: ${invited.size}.`);
  if (apply) {
    const changedDiscovery = accountPlan.size > 0 || profilePlan.size > 0;
    for (const [uid, { account, patch }] of accountPlan) {
      const batch = db.batch();
      batch.update(account.ref, patch, { lastUpdateTime: account.updateTime });
      const profile = profilePlan.get(uid);
      if (profile) batch.update(profile.profile.ref, profile.patch, { lastUpdateTime: profile.profile.updateTime });
      await batch.commit();
      profilePlan.delete(uid);
      await db.recursiveDelete(db.doc(`rateLimits/${uid}`));
    }
    for (const { profile, patch } of profilePlan.values()) await profile.ref.update(patch, { lastUpdateTime: profile.updateTime });
    for (const [match, patch] of matchPlan) await match.ref.update(patch, { lastUpdateTime: match.updateTime });
    await db.runTransaction(async tx => {
      const directory = await tx.get(db.doc('betaDirectory/current'));
      const current = await tx.get(activeInvites(db));
      const slots = await tx.get(discoverySlots(db));
      if (current.size > betaCapacity) throw new Error(overCapacity);
      syncDirectory(tx, directory, slots, current.docs.map(doc => doc.id), changedDiscovery);
    });
    console.log('Migrazione completata. Consensi e messaggi restano invariati.');
  } else console.log('Anteprima. Verifica il backup e aggiungi --apply per scrivere.');
} finally { await db.terminate(); await deleteApp(app); }
