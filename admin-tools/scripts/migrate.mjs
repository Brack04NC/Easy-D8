import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeApp, applicationDefault, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
const args = process.argv.slice(2); const project = args.includes('--project') ? args[args.indexOf('--project') + 1] : '';
const emulator = args.includes('--emulator'); const env = fileURLToPath(new URL('../.env.admin',import.meta.url));
if (!emulator && existsSync(env)) process.loadEnvFile(env);
if (!project || project.startsWith('--')) throw new Error('Indica --project ID; --apply esegue la migrazione.');
if (emulator) {
  if (project !== 'demo-easy-d8') throw new Error('Usa demo-easy-d8.');
  process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'; process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8180';
} else if (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST || (process.env.GOOGLE_CLOUD_PROJECT && process.env.GOOGLE_CLOUD_PROJECT!==project)) throw new Error('Ambiente/progetto non corrispondenti.');
const app=initializeApp({projectId:project,...(emulator?{}:{credential:applicationDefault()})}); const db=getFirestore(app); const auth=getAuth(app);
try {
  const plan=[];
  for (const a of (await db.collection('accounts').get()).docs) {
    const old=a.data(); if(old.schemaVersion===2) continue;
    const user=await auth.getUser(a.id); const p=await db.doc(`profiles/${a.id}`).get();
    let birth;
    if(old.birthDate){
      const d=typeof old.birthDate==='string'?new Date(old.birthDate+'T00:00:00Z'):old.birthDate.toDate();
      if(!Number.isFinite(d.getTime()) || (typeof old.birthDate==='string' && d.toISOString().slice(0,10)!==old.birthDate)) throw new Error('Data di nascita non valida: '+a.id);
      birth=Timestamp.fromDate(d);
    }
    if(old.profileComplete && (!birth || !p.exists)) throw new Error('Profilo incompleto da esaminare: '+a.id);
    const status=['blocked','deleting'].includes(old.status)?old.status:user.emailVerified&&(old.profileComplete||old.role==='admin')?'active':'pending';
    const patch={schemaVersion:2,email:user.email||'',emailLower:(user.email||'').toLowerCase(),emailVerified:user.emailVerified,status,updatedAt:FieldValue.serverTimestamp(),...(birth?{birthDate:birth}:{})};
    let age;
    if(birth){const now=new Date(),d=birth.toDate();age=now.getUTCFullYear()-d.getUTCFullYear()-(now.getUTCMonth()<d.getUTCMonth()||(now.getUTCMonth()===d.getUTCMonth()&&now.getUTCDate()<d.getUTCDate())?1:0);if(age<18||age>99)throw new Error('Età da esaminare: '+a.id);}
    plan.push({a,p,patch,age,status,visible:status==='active'&&old.preferences.visible===true});
  }
  const matches=(await db.collection('matches').get()).docs.filter(m=>!('lastMessageId' in m.data())||m.get('status')==='blocked');
  console.log('Account da aggiornare: '+plan.length+'; match da normalizzare: '+matches.length);
  if(args.includes('--apply')){
    for(const item of plan){const batch=db.batch();batch.update(item.a.ref,item.patch);if(item.p.exists)batch.update(item.p.ref,{status:item.status,visible:item.visible,...(item.age!==undefined?{age:item.age}:{}),updatedAt:FieldValue.serverTimestamp()});await batch.commit();
      await db.recursiveDelete(db.doc(`rateLimits/${item.a.id}`));
    }
    for(const m of matches) await m.ref.update({lastMessageId:m.get('lastMessageId')||'',status:m.get('status')==='blocked'?'active':m.get('status')});
    console.log('Migrazione completata. Nessun account, match o messaggio eliminato; azzerati solo i vecchi contatori di frequenza.');
  } else console.log('Anteprima: nessun dato modificato. Verifica il backup e aggiungi --apply.');
} finally {await db.terminate();await deleteApp(app);}
