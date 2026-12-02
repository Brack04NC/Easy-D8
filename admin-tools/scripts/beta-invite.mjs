import { parseArgs } from 'node:util';
import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { activeInvites, betaCapacity, discoverySlots, guardProject, matchingConsented, syncDirectory, validUid } from './trusted-project.mjs';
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
if ((!email && !uid) || (values.email !== undefined && (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
    (uid !== undefined && (!revoke || values.email !== undefined || !validUid.test(uid)))) {
  throw new Error('Uso: npm run beta:invite -- --project ID --email EMAIL [--revoke] [--emulator] [--apply]. Per revocare, puoi indicare --uid UID al posto di --email.');
}

guardProject(project, emulator);

if (!apply) {
  console.log(`Anteprima per ${project}. Aggiungi --apply per ${revoke ? 'revocare' : 'attivare'} l’invito.`);
} else {
  const app = initializeApp({ projectId: project, ...(emulator ? {} : { credential: applicationDefault() }) });
  const auth = getAuth(app);
  const db = getFirestore(app);
  const full = `Beta al limite di ${betaCapacity} inviti attivi. Revoca un invito prima di aggiungerne un altro.`;

  async function findUser() {
    try { return await auth.getUserByEmail(email); }
    catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
    if (revoke) return undefined;
    if ((await activeInvites(db).get()).size >= betaCapacity) throw new Error(full);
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
        const [invite, profile, directory] = await tx.getAll(ref, profileRef, db.doc('betaDirectory/current'));
        const roster = new Set((await tx.get(activeInvites(db))).docs.map(doc => doc.id));
        const slots = await tx.get(discoverySlots(db));
        if (revoke) {
          if (invite.get('active') === true) tx.update(ref, { active: false, updatedAt: FieldValue.serverTimestamp() });
          const wasVisible = profile.exists && profile.get('visible') !== false;
          if (wasVisible) {
            tx.update(profileRef, { visible: false, updatedAt: FieldValue.serverTimestamp() });
          }
          roster.delete(target);
          syncDirectory(tx, directory, slots, roster, wasVisible);
          return;
        }
        const [account, deletion] = await tx.getAll(db.doc(`accounts/${target}`), db.doc(`deletionJobs/${target}`));
        if (deletion.exists || account.get('status') === 'deleting') throw new Error('Account non disponibile.');
        roster.add(target);
        if (roster.size > betaCapacity) throw new Error(full);
        if (invite.get('active') !== true) tx.set(ref, {
          active: true,
          ...(invite.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        const visible = account.get('status') === 'active' && account.get('preferences.visible') === true &&
          matchingConsented(account.data());
        const changedVisibility = profile.exists && profile.get('visible') !== visible;
        if (changedVisibility) {
          tx.update(profileRef, { visible, updatedAt: FieldValue.serverTimestamp() });
        }
        syncDirectory(tx, directory, slots, roster, changedVisibility);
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
    const detail = [full, 'Account non disponibile.'].includes(error.message) ? error.message : `Operazione non riuscita (${error.code || 'errore sconosciuto'}).`;
    console.error(inviteSaved ? `Invito salvato, generazione dei link incompleta. ${detail} Ripeti il comando per ottenere nuovi link.` : detail);
    process.exitCode = 1;
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
}
