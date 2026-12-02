import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';

const demoProject = 'demo-easy-d8';
const emulatorHosts = {
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180',
};

export const validUid = /^[A-Za-z0-9_-]{1,128}$/;
export const betaCapacity = 20;

export function guardProject(project, emulator) {
  if (!project || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) throw new Error('Indica un ID progetto Firebase valido con --project.');
  if (emulator) {
    if (project !== demoProject) throw new Error(`Gli emulatori di questo script usano solo ${demoProject}.`);
    for (const [name, fallback] of Object.entries(emulatorHosts)) {
      const host = process.env[name] || fallback;
      if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error(`L’emulatore ${name} deve essere locale.`);
      process.env[name] = host;
    }
    return;
  }
  if (project === demoProject) throw new Error('Per il progetto demo serve --emulator.');
  const envFile = fileURLToPath(new URL('../.env.admin', import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (Object.keys(emulatorHosts).some(name => process.env[name])) throw new Error('Rimuovi le variabili degli emulatori o usa --emulator.');
  if (process.env.GOOGLE_CLOUD_PROJECT !== project || (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== project)) {
    throw new Error('Imposta GOOGLE_CLOUD_PROJECT in .env.admin o nella shell affinché corrisponda a --project.');
  }
}

export function activeInvites(db) {
  return db.collection('betaInvites').where('active', '==', true).limit(betaCapacity + 2);
}

export function discoverySlots(db) {
  return db.collection('betaDiscoverySlots').limit(betaCapacity + 1);
}

export function matchingConsented(account) {
  return account?.communityVersion === '2' && account.communityAcceptedAt instanceof Timestamp &&
    account.matchingConsent?.version === '1' && account.matchingConsent.acceptedAt instanceof Timestamp &&
    account.matchingConsent.withdrawnAt === null;
}

export function syncDirectory(tx, directory, slots, uids, notify = false) {
  const desired = [...uids].sort().slice(0, betaCapacity);
  const data = directory.data();
  let changed = Object.keys(data ?? {}).length !== 1 || !Array.isArray(data.uids) ||
    data.uids.length !== desired.length || desired.some((uid, index) => uid !== data.uids[index]);
  if (changed) tx.set(directory.ref, { uids: desired });

  const db = directory.ref.firestore;
  const existing = new Map(slots.docs.map(doc => [doc.id, doc]));
  const unassigned = new Set(desired);
  const available = [];
  for (let index = 1; index <= betaCapacity; index++) {
    const id = String(index);
    const slot = existing.get(id);
    existing.delete(id);
    if (slot && Object.keys(slot.data()).length === 1 && unassigned.delete(slot.get('uid'))) continue;
    available.push({ id, slot });
  }
  const pending = [...unassigned];
  for (const [index, { id, slot }] of available.entries()) {
    if (index < pending.length) {
      tx.set(db.doc(`betaDiscoverySlots/${id}`), { uid: pending[index] });
      changed = true;
    } else if (slot) {
      tx.delete(slot.ref);
      changed = true;
    }
  }
  for (const stale of existing.values()) {
    tx.delete(stale.ref);
    changed = true;
  }
  if (changed || notify) tx.set(db.doc('betaDiscovery/current'), { updatedAt: FieldValue.serverTimestamp() });
}
