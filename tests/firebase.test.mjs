import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential, signInWithEmailAndPassword, signInAnonymously, signOut, createUserWithEmailAndPassword, sendEmailVerification, applyActionCode, sendPasswordResetEmail, verifyPasswordResetCode, confirmPasswordReset } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, limit, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { createOperations } from '../src/lib/firebase/operations.ts';
const requireAdmin = createRequire(new URL('../admin-tools/package.json',import.meta.url));
const {initializeApp:initializeAdmin,deleteApp:deleteAdmin}=requireAdmin('firebase-admin/app');
const {getAuth:adminAuth}=requireAdmin('firebase-admin/auth');
const {getFirestore:adminDb,FieldValue,Timestamp:AdminTimestamp}=requireAdmin('firebase-admin/firestore');
const run=promisify(execFile);
if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST || process.env.GCLOUD_PROJECT!=='demo-easy-d8') throw new Error('Tests require demo-easy-d8 Auth/Firestore emulators.');
const profile=name=>({name,birthDate:'1996-04-20',bio:'Rispetto e consenso.',city:'Osimo',gender:'Non binario',intentions:['Solo se c’è intesa'],imageUrl:'',visible:true,acceptCommunity:true});
const denied=e=>['permission-denied','unauthenticated','failed-precondition','invalid-argument'].includes(e.code);
const deniedByRules = error => error.code === 'permission-denied';

test('Firebase direct: real SDK, Auth tokens, Rules and offline administration', {timeout:180000}, async t=>{
 const adminApp=initializeAdmin({projectId:'demo-easy-d8'},'integration-admin');
 const authServer=adminAuth(adminApp), server=adminDb(adminApp), apps=[];
 for(const c of await server.listCollections()) await server.recursiveDelete(c);
 async function client(name,verified=true,signIn=true,invited=true){
  const uid=`test-${name}`,email=`${name}@example.test`,password='EasyD8-Local-Only-Password!';
  await authServer.createUser({uid,email,password,emailVerified:verified});
  if (invited) await server.doc(`betaInvites/${uid}`).set({active:true});
  const app=initializeApp({projectId:'demo-easy-d8',apiKey:'demo-api-key',authDomain:'demo-easy-d8.firebaseapp.com',appId:'demo-app-id'},name);apps.push(app);
  const auth=getAuth(app);connectAuthEmulator(auth,`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`,{disableWarnings:true});
  const db=getFirestore(app),[host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');connectFirestoreEmulator(db,host,Number(port));
  if(signIn)await signInWithEmailAndPassword(auth,email,password);
  const call=createOperations({auth,db}); if(signIn && verified && invited)await call('initializeAccount');
  return{uid,email,password,app,auth,db,call};
 }
 function matchFeed(client) {
  return query(collection(client.db,'matches'),where('members','array-contains',client.uid),where('lastMessage','==',''),orderBy('updatedAt','desc'),limit(100));
 }
 async function rawBudget(c,batch,action,key){
  const ref=doc(c.db,'rateLimits',c.uid,'actions',action),old=(await getDoc(ref)).data();
  batch.set(ref,{count:old?old.count+1:1,windowStartedAt:old?.windowStartedAt||serverTimestamp(),operationId:key,updatedAt:serverTimestamp()});
 }
 try{
  const alice=await client('alice'),bob=await client('bob'),mallory=await client('mallory'),moderator=await client('moderator'),unverified=await client('unverified',false),minor=await client('minor');
  await t.test('email signup, verification and password recovery use the real SDK flow',async()=>{
   const c=await client('signup-holder',true,false);const email='sdk-signup@example.test';const password='Local-Signup-Password-123!';
   await createUserWithEmailAndPassword(c.auth,email,password);const id=c.auth.currentUser.uid;
   await server.doc(`betaInvites/${id}`).set({active:true});
   await assert.rejects(c.call('initializeAccount'),deniedByRules);
   await sendEmailVerification(c.auth.currentUser);
   async function code(type){const response=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/demo-easy-d8/oobCodes`);const payload=await response.json();const found=payload.oobCodes.find(x=>x.email===email&&x.requestType===type);assert.ok(found);return found.oobCode;}
   await applyActionCode(c.auth,await code('VERIFY_EMAIL'));await c.auth.currentUser.reload();await c.auth.currentUser.getIdToken(true);await c.call('initializeAccount');await c.call('saveProfile',profile('SDK signup'));
   await sendPasswordResetEmail(c.auth,email);const reset=await code('PASSWORD_RESET');assert.equal(await verifyPasswordResetCode(c.auth,reset),email);await confirmPasswordReset(c.auth,reset,'New-Local-Password-456!');await signOut(c.auth);await signInWithEmailAndPassword(c.auth,email,'New-Local-Password-456!');await c.call('initializeAccount');assert.equal((await getDoc(doc(c.db,'accounts',id))).get('status'),'active');
  });
  await t.test('verified accounts require an active UID invitation and invitation lookups are private', async () => {
   const candidate = await client('not-invited', true, true, false);
   const invite = doc(candidate.db, 'betaInvites', candidate.uid);
   assert.equal((await getDoc(invite)).exists(), false);
   await assert.rejects(candidate.call('initializeAccount'), deniedByRules);
   await assert.rejects(setDoc(invite, {active:true}), deniedByRules);
   await assert.rejects(getDoc(doc(candidate.db,'betaInvites',alice.uid)), deniedByRules);
   await assert.rejects(getDocs(collection(alice.db,'betaInvites')), deniedByRules);

   await server.doc(`betaInvites/${candidate.uid}`).set({active:false});
   assert.equal((await getDoc(invite)).get('active'), false);
   await assert.rejects(candidate.call('initializeAccount'), deniedByRules);
   await assert.rejects(updateDoc(invite, {active:true}), deniedByRules);

   await server.doc(`betaInvites/${candidate.uid}`).update({active:true});
   await candidate.call('initializeAccount');
   assert.equal((await getDoc(doc(candidate.db,'accounts',candidate.uid))).get('status'),'pending');
  });
  await t.test('initialization is idempotent, stores immutable user role and rejects self-promotion',async()=>{
   await alice.call('initializeAccount');const a=(await getDoc(doc(alice.db,'accounts',alice.uid))).data();assert.equal(a.schemaVersion,2);assert.equal(a.role,'user');assert.equal(a.status,'pending');
   await assert.rejects(updateDoc(doc(alice.db,'accounts',alice.uid),{role:'admin'}),denied);
   await assert.rejects(setDoc(doc(alice.db,'accounts','other'),{...a,role:'admin'}),denied);
  });
  await t.test('unverified identities cannot complete or browse profiles',async()=>{
   await assert.rejects(getDoc(doc(unverified.db,'betaInvites',unverified.uid)), deniedByRules);
   await assert.rejects(unverified.call('initializeAccount'), deniedByRules);
   await assert.rejects(unverified.call('saveProfile',profile('Unverified')),denied);
   await assert.rejects(getDocs(query(collection(unverified.db,'profiles'),where('status','==','active'),where('visible','==',true),where('age','>=',18),where('age','<=',99),limit(50))),denied);
  });
  await t.test('unauthenticated and anonymous browsers have no data access',async()=>{
   const c=await client('guest',true,false);await assert.rejects(getDoc(doc(c.db,'profiles',alice.uid)),denied);await signInAnonymously(c.auth);await assert.rejects(c.call('initializeAccount'),denied);await assert.rejects(getDoc(doc(c.db,'accounts',alice.uid)),denied);
  });
  await t.test('Rules reject a forged adult age for an underage birth date outside app validation',async()=>{
   const batch=writeBatch(minor.db);await rawBudget(minor,batch,'profile','profile');const {birthDate:_,acceptCommunity:__,...fields}=profile('Minor');
   batch.update(doc(minor.db,'accounts',minor.uid),{birthDate:Timestamp.fromDate(new Date('2015-01-01T00:00:00Z')),profileComplete:true,status:'active',communityVersion:'1',communityAcceptedAt:serverTimestamp(),updatedAt:serverTimestamp()});
   batch.set(doc(minor.db,'profiles',minor.uid),{...fields,age:30,status:'active',verified:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});await assert.rejects(batch.commit(),denied);
  });
  for(const[c,name]of[[alice,'Alice'],[bob,'Bob'],[mallory,'Mallory']])await c.call('saveProfile',profile(name));
  await t.test('profiles, preferences and saved data survive logout/login',async()=>{
   await alice.call('savePreferences',{ageMin:21,ageMax:45,gender:'Tutti',city:'Osimo',intentions:[],visible:true});await alice.call('setSaved',{targetUid:bob.uid,saved:true});
   await signOut(alice.auth);await signInWithEmailAndPassword(alice.auth,alice.email,alice.password);await alice.call('initializeAccount');
   assert.equal((await getDoc(doc(alice.db,'accounts',alice.uid))).get('preferences.ageMin'),21);assert.equal((await getDoc(doc(alice.db,'profiles',alice.uid))).get('name'),'Alice');assert.ok((await getDoc(doc(alice.db,'accounts',alice.uid,'saved',bob.uid))).exists());
   await assert.rejects(getDoc(doc(bob.db,'accounts',alice.uid)),denied);await assert.rejects(getDocs(collection(bob.db,'accounts',alice.uid,'saved')),denied);
  });
  await t.test('birth date is immutable and private, verification badge cannot be forged',async()=>{
   await assert.rejects(alice.call('saveProfile',{...profile('Alice'),birthDate:'1995-01-01'}),denied);
   await assert.rejects(updateDoc(doc(alice.db,'profiles',alice.uid),{verified:true}),denied);
   assert.equal('birthDate' in (await getDoc(doc(bob.db,'profiles',alice.uid))).data(),false);
  });
  await t.test('profile age cannot be edited without matching the private birth date',async()=>{
   await assert.rejects(updateDoc(doc(alice.db,'profiles',alice.uid),{age:18,updatedAt:serverTimestamp()}),denied);
  });
  await t.test('discovery is bounded and excludes hidden profiles',async()=>{
   await assert.rejects(getDocs(collection(alice.db,'profiles')),denied);
   await alice.call('savePreferences',{ageMin:21,ageMax:45,gender:'Tutti',city:'',intentions:[],visible:false});
   await assert.rejects(getDoc(doc(bob.db,'profiles',alice.uid)),denied);
   const q=query(collection(bob.db,'profiles'),where('status','==','active'),where('visible','==',true),where('age','>=',18),where('age','<=',99),limit(50));assert.ok(!(await getDocs(q)).docs.some(d=>d.id===alice.uid));
   await alice.call('savePreferences',{ageMin:21,ageMax:45,gender:'Tutti',city:'',intentions:[],visible:true});
  });
  let matchId;
  await t.test('unilateral interests cannot create forged matches; reciprocal interests create one',async()=>{
   assert.equal((await alice.call('likeProfile',{targetUid:bob.uid})).matched,false);assert.equal((await server.collection('matches').get()).size,0);
   const id=[alice.uid,bob.uid].sort().join('~');const a=(await getDoc(doc(alice.db,'profiles',alice.uid))).data(),b=(await getDoc(doc(alice.db,'profiles',bob.uid))).data();const summary=p=>({name:p.name,age:p.age,city:p.city,imageUrl:p.imageUrl});
   await assert.rejects(setDoc(doc(alice.db,'matches',id),{members:[alice.uid,bob.uid].sort(),memberProfiles:{[alice.uid]:summary(a),[bob.uid]:summary(b)},status:'active',lastMessage:'',lastMessageId:'',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}),denied);
   const result=await bob.call('likeProfile',{targetUid:alice.uid});assert.equal(result.matched,true);matchId=result.matchId;assert.equal((await server.collection('matches').get()).size,1);
  });
  await t.test('concurrent reciprocal interests complete a match',async()=>{
   const results=await Promise.all([bob.call('likeProfile',{targetUid:mallory.uid}),mallory.call('likeProfile',{targetUid:bob.uid})]);assert.ok(results.some(r=>r.matched));
   assert.ok((await server.doc(`matches/${[bob.uid,mallory.uid].sort().join('~')}`).get()).exists);
  });
  await t.test('messages are persistent, participant-only and idempotent',async()=>{
   const msg={matchId,messageId:'message-id-alice-0001',text:'Ciao, conosciamoci con rispetto.'};await alice.call('sendMessage',msg);await alice.call('sendMessage',msg);
   assert.equal((await server.collection(`matches/${matchId}/messages`).get()).size,1);assert.equal((await getDoc(doc(bob.db,'matches',matchId,'messages',msg.messageId))).get('text'),msg.text);
   const match = (await getDocs(matchFeed(bob))).docs.find(item => item.id === matchId);
   assert.equal(match.get('lastMessage'), '');
   assert.equal(match.get('lastMessageId'), msg.messageId);
   await assert.rejects(getDoc(doc(mallory.db,'matches',matchId,'messages',msg.messageId)),denied);await assert.rejects(mallory.call('sendMessage',{...msg,messageId:'intruder-message-0001'}),denied);
   await assert.rejects(updateDoc(doc(alice.db,'matches',matchId),{lastMessage:'Forged message'}),denied);await assert.rejects(updateDoc(doc(alice.db,'matches',matchId,'messages',msg.messageId),{text:'Rewritten'}),denied);
  });
  await t.test('revoking an invitation denies future community access in an existing session', async () => {
   const invite = server.doc(`betaInvites/${alice.uid}`);
   await invite.update({active:false});
   try {
    assert.ok(alice.auth.currentUser);
    assert.equal((await getDoc(doc(alice.db,'betaInvites',alice.uid))).get('active'), false);
    await assert.rejects(getDoc(doc(alice.db,'accounts',alice.uid)), deniedByRules);
    await assert.rejects(getDoc(doc(alice.db,'profiles',alice.uid)), deniedByRules);
    await assert.rejects(getDocs(matchFeed(alice)), deniedByRules);
    for (const client of [alice, bob]) {
     await assert.rejects(getDoc(doc(client.db,'matches',matchId,'messages','message-id-alice-0001')), deniedByRules);
     await assert.rejects(client.call('sendMessage',{matchId,messageId:'revoked-invite-message',text:'Disabled'}), deniedByRules);
    }
   } finally {
    await invite.update({active:true});
   }
   assert.ok((await getDocs(matchFeed(alice))).docs.some(match => match.id === matchId));
  });
  await t.test('personal blocks revoke both directions of chat and can be removed',async()=>{
   await bob.call('blockProfile',{targetUid:alice.uid,blocked:true});
   for(const [client, peer] of [[alice,bob],[bob,alice]]) {
    await assert.rejects(getDoc(doc(client.db,'profiles',peer.uid)), deniedByRules);
    await assert.rejects(getDoc(doc(client.db,'matches',matchId)), deniedByRules);
    await assert.rejects(getDoc(doc(client.db,'matches',matchId,'messages','message-id-alice-0001')), deniedByRules);
    await assert.rejects(getDocs(query(collection(client.db,'matches',matchId,'messages'),limit(100))), deniedByRules);
    await assert.rejects(client.call('sendMessage',{matchId,messageId:'blocked-message-0001',text:'Blocked'}), deniedByRules);
    await assert.rejects(client.call('likeProfile',{targetUid:peer.uid}), deniedByRules);
    const match = (await getDocs(matchFeed(client))).docs.find(item => item.id === matchId);
    assert.equal(match.get('lastMessage'), '');
   }
   await assert.rejects(alice.call('blockProfile',{targetUid:bob.uid,blocked:false}),denied);
   await bob.call('blockProfile',{targetUid:alice.uid,blocked:false});await bob.call('sendMessage',{matchId,messageId:'unblocked-message-001',text:'Ora possiamo parlare.'});
  });
  await t.test('reports cannot be forged or spammed by bypassing browser checks',async()=>{
   const reporter=await client('reporter');await reporter.call('saveProfile',profile('Reporter'));
   const batch=writeBatch(reporter.db);await rawBudget(reporter,batch,'reports','first');for(const id of['first','second'])batch.set(doc(reporter.db,'reports',id),{fromUid:reporter.uid,targetUid:alice.uid,reason:'Segnalazione di prova.',status:'open',createdAt:serverTimestamp()});await assert.rejects(batch.commit(),denied);
   for(let i=0;i<5;i++)await reporter.call('reportProfile',{targetUid:alice.uid,reason:'Segnalazione fittizia di test.'});
   await assert.rejects(reporter.call('reportProfile',{targetUid:alice.uid,reason:'Oltre il limite di test.'}),e=>e.code==='resource-exhausted');
   await assert.rejects(setDoc(doc(reporter.db,'rateLimits',reporter.uid,'actions','reports'),{count:1,windowStartedAt:serverTimestamp(),operationId:'bypass',updatedAt:serverTimestamp()}),denied);
  });
  await t.test('a rate-limit window resets only after its server-side expiry',async()=>{
   await server.doc('rateLimits/test-reporter/actions/reports').update({windowStartedAt:AdminTimestamp.fromMillis(Date.now()-61000)});
   const reporterAuth=getAuth(apps.find(app=>app.name==='reporter'));const reporterDb=getFirestore(apps.find(app=>app.name==='reporter'));await createOperations({auth:reporterAuth,db:reporterDb})('reportProfile',{targetUid:alice.uid,reason:'Nuova finestra di prova.'});assert.equal((await server.doc('rateLimits/test-reporter/actions/reports').get()).get('count'),1);
  });
  await t.test('admin requires trusted Auth claim plus current Firestore role',async()=>{
   for(const[name,data]of[['adminListUsers',{}],['adminGetUser',{targetUid:bob.uid}],['adminSetStatus',{targetUid:bob.uid,blocked:true,reason:'Forged role'}]])await assert.rejects(alice.call(name,data),denied);
   await authServer.setCustomUserClaims(mallory.uid,{admin:true});await mallory.auth.currentUser.getIdToken(true);await assert.rejects(getDocs(query(collection(mallory.db,'accounts'),limit(25))),denied);
   await run(process.execPath,['admin-tools/scripts/set-admin.mjs','--project','demo-easy-d8','--email',moderator.email,'--emulator'],{cwd:process.cwd(),env:process.env});await moderator.auth.currentUser.getIdToken(true);
   const list=await moderator.call('adminListUsers');assert.ok(list.users.some(u=>u.uid===bob.uid));
   const detail=await moderator.call('adminGetUser',{targetUid:alice.uid});assert.equal(detail.account.birthDate,'1996-04-20');assert.equal(detail.reports.length,6);assert.equal(detail.authentication,null);
   await assert.rejects(getDoc(doc(moderator.db,'matches',matchId,'messages','message-id-alice-0001')),denied);
  });
  await t.test('admin lists all app accounts with pagination and exact email search',async()=>{
   const batch=server.batch();for(let i=0;i<31;i++){const id=`paging-${String(i).padStart(3,'0')}`;batch.set(server.doc(`accounts/${id}`),{schemaVersion:2,email:`${id}@example.test`,emailLower:`${id}@example.test`,emailVerified:false,role:'user',status:'pending',profileComplete:false,preferences:{ageMin:18,ageMax:99,gender:'Tutti',city:'',intentions:[],visible:true},createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});}await batch.commit();
   let cursor,all=[];do{const page=await moderator.call('adminListUsers',cursor?{cursor}:{});all.push(...page.users.map(u=>u.uid));cursor=page.nextCursor;}while(cursor);assert.equal(new Set(all).size,all.length);assert.equal(all.length,(await server.collection('accounts').get()).size);
   assert.equal((await moderator.call('adminListUsers',{email:bob.email})).users[0].uid,bob.uid);
  });
  await t.test('admin blocks app access immediately with an existing Auth session, then unblocks',async()=>{
   await moderator.call('adminSetStatus',{targetUid:bob.uid,blocked:true,reason:'Blocco di prova motivato.'});assert.equal((await authServer.getUser(bob.uid)).disabled,false);
   await assert.rejects(getDoc(doc(bob.db,'profiles',alice.uid)),denied);await assert.rejects(bob.call('sendMessage',{matchId,messageId:'global-block-msg-0001',text:'Blocked'}),denied);
   await assert.rejects(bob.call('savePreferences',{ageMin:18,ageMax:99,gender:'Tutti',city:'',intentions:[],visible:true}),denied);
   await bob.call('initializeAccount');assert.equal((await getDoc(doc(bob.db,'accounts',bob.uid))).get('status'),'blocked');
   await moderator.call('adminSetStatus',{targetUid:bob.uid,blocked:false,reason:'Sblocco di prova motivato.'});await bob.call('sendMessage',{matchId,messageId:'global-unblock-msg-01',text:'Sbloccato.'});
   await assert.rejects(moderator.call('adminSetStatus',{targetUid:moderator.uid,blocked:true,reason:'Self block'}),denied);
  });
  await t.test('stale admin claims cannot bypass role revocation',async()=>{
   await server.doc(`accounts/${moderator.uid}`).update({role:'user'});await assert.rejects(getDoc(doc(moderator.db,'accounts',bob.uid)),denied);await server.doc(`accounts/${moderator.uid}`).update({role:'admin'});
  });
  await t.test('admin unblocking cannot republish a profile whose invitation was revoked', async () => {
   await moderator.call('adminSetStatus', {targetUid:bob.uid,blocked:true,reason:'Blocco di prova motivato.'});
   const invite = server.doc(`betaInvites/${bob.uid}`);
   const profile = server.doc(`profiles/${bob.uid}`);
   await invite.update({active:false});
   const unblock = () => moderator.call('adminSetStatus', {targetUid:bob.uid,blocked:false,reason:'Sblocco di prova motivato.'});
   try {
    await assert.rejects(unblock(), deniedByRules);
    assert.equal((await profile.get()).get('visible'), false);
   } finally {
    await invite.update({active:true});
   }
   await unblock();
   assert.equal((await profile.get()).get('visible'), true);
  });
  await t.test('admin deletion hides immediately; offline tool completes Auth and related data removal',async()=>{
   await moderator.call('adminRequestDeletion',{targetUid:bob.uid,reason:'Cancellazione di prova.',confirmation:bob.uid});
   assert.equal((await server.doc(`accounts/${bob.uid}`).get()).get('status'),'deleting');assert.equal((await server.doc(`profiles/${bob.uid}`).get()).get('visible'),false);assert.equal((await server.doc(`deletionJobs/${bob.uid}`).get()).get('status'),'queued');
   assert.ok(await authServer.getUser(bob.uid));await assert.rejects(getDoc(doc(bob.db,'profiles',alice.uid)),denied);
   await run(process.execPath,['admin-tools/scripts/cleanup.mjs','--project','demo-easy-d8','--emulator','--target',bob.uid],{cwd:process.cwd(),env:process.env});assert.ok(await authServer.getUser(bob.uid));
   await run(process.execPath,['admin-tools/scripts/cleanup.mjs','--project','demo-easy-d8','--emulator','--target',bob.uid,'--apply'],{cwd:process.cwd(),env:process.env});
   await assert.rejects(authServer.getUser(bob.uid),e=>e.code==='auth/user-not-found');assert.equal((await server.doc(`accounts/${bob.uid}`).get()).exists,false);assert.equal((await server.doc(`profiles/${bob.uid}`).get()).exists,false);assert.equal((await server.doc(`matches/${matchId}`).get()).exists,false);assert.equal((await server.collection(`matches/${matchId}/messages`).get()).size,0);assert.equal((await server.doc(`accounts/${alice.uid}/saved/${bob.uid}`).get()).exists,false);assert.equal((await server.doc(`deletionJobs/${bob.uid}`).get()).get('status'),'complete');
  });
  await t.test('offline cleanup recovers an expired lease and retries errors',async()=>{
   for(const name of['expired','errored']){const c=await client(name);await c.call('saveProfile',profile(name));await moderator.call('adminRequestDeletion',{targetUid:c.uid,reason:'Richiesta di prova.',confirmation:c.uid});await server.doc(`deletionJobs/${c.uid}`).update(name==='expired'?{status:'processing',owner:'old-process',leaseExpiresAt:AdminTimestamp.fromMillis(Date.now()-10000)}:{status:'error',error:'Test retry'});}
   await run(process.execPath,['admin-tools/scripts/cleanup.mjs','--project','demo-easy-d8','--emulator','--all','--apply'],{cwd:process.cwd(),env:process.env});
   for(const name of['expired','errored'])assert.equal((await server.doc(`deletionJobs/test-${name}`).get()).get('status'),'complete');
  });
  await t.test('an invited account loses access while its changed email is unverified',async()=>{
   const c=await client('email-change');await c.call('saveProfile',profile('Email change'));
   await authServer.updateUser(c.uid,{emailVerified:false});await c.auth.currentUser.reload();await c.auth.currentUser.getIdToken(true);
   await assert.rejects(c.call('initializeAccount'), deniedByRules);
   await assert.rejects(getDoc(doc(c.db,'betaInvites',c.uid)), deniedByRules);
   await authServer.updateUser(c.uid,{emailVerified:true});await c.auth.currentUser.reload();await c.auth.currentUser.getIdToken(true);
   await c.call('initializeAccount');
   assert.equal((await getDoc(doc(c.db,'accounts',c.uid))).get('status'),'active');
  });
  await t.test('beta access is limited to the email/password provider',async()=>{
   const c=await client('google-container',true,false);
   const token=JSON.stringify({sub:'google-test-subject',email:'google-test@example.test',email_verified:true,name:'Google TEST'});
   await signInWithCredential(c.auth,GoogleAuthProvider.credential(token));
   const uid = c.auth.currentUser.uid;
   await server.doc(`betaInvites/${uid}`).set({active:true});
   await assert.rejects(getDoc(doc(c.db,'betaInvites',uid)), deniedByRules);
   await assert.rejects(c.call('initializeAccount'), deniedByRules);
  });
  await t.test('legacy migration is preview-first, preserves data and converts private birth dates',async()=>{
   const id='legacy-account';await authServer.createUser({uid:id,email:'legacy@example.test',password:'Local-Only-Password!',emailVerified:true});await server.doc(`accounts/${id}`).set({email:'legacy@example.test',role:'user',status:'active',profileComplete:true,birthDate:'1996-04-20',preferences:{ageMin:18,ageMax:99,gender:'Tutti',city:'',intentions:[],visible:true},createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});await server.doc(`profiles/${id}`).set({name:'Legacy',age:30,bio:'',city:'Osimo',gender:'Uomo',intentions:['Solo se c’è intesa'],imageUrl:'',visible:true,status:'active',verified:false,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
   const legacyMatch=`${id}~${alice.uid}`;await server.doc(`blocks/${id}~${alice.uid}`).set({fromUid:id,toUid:alice.uid,participants:[id,alice.uid],createdAt:FieldValue.serverTimestamp()});await server.doc(`matches/${legacyMatch}`).set({members:[id,alice.uid],memberProfiles:{[id]:{name:'Legacy',age:30,city:'Osimo',imageUrl:''},[alice.uid]:{name:'Alice',age:30,city:'Osimo',imageUrl:''}},status:'blocked',lastMessage:'Old message',createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
   const args=['admin-tools/scripts/migrate.mjs','--project','demo-easy-d8','--emulator'];await run(process.execPath,args,{env:process.env});assert.equal((await server.doc(`accounts/${id}`).get()).get('birthDate'),'1996-04-20');await run(process.execPath,[...args,'--apply'],{env:process.env});const a=(await server.doc(`accounts/${id}`).get()).data();assert.equal(a.schemaVersion,2);assert.equal(a.birthDate.toDate().toISOString().slice(0,10),'1996-04-20');assert.equal((await server.doc(`profiles/${id}`).get()).get('name'),'Legacy');assert.equal((await server.doc(`matches/${legacyMatch}`).get()).get('status'),'active');
   await server.doc(`betaInvites/${id}`).set({active:true});
   const c=await client('legacy-container',true,false);await signInWithEmailAndPassword(c.auth,'legacy@example.test','Local-Only-Password!');await c.call('initializeAccount');await c.call('blockProfile',{targetUid:alice.uid,blocked:false});
   await assert.rejects(getDoc(doc(c.db,'matches',legacyMatch)),deniedByRules);
   await assert.rejects(getDocs(query(collection(c.db,'matches'),where('members','array-contains',id),limit(100))),deniedByRules);
   assert.ok(!(await getDocs(matchFeed({...c,uid:id}))).docs.some(match => match.id === legacyMatch));
   await server.doc(`matches/${legacyMatch}`).update({lastMessage:''});
   await c.call('sendMessage',{matchId:legacyMatch,messageId:'migrated-message-0001',text:'Dopo la migrazione.'});assert.equal((await server.doc(`matches/${legacyMatch}/messages/migrated-message-0001`).get()).get('text'),'Dopo la migrazione.');
  });
 } finally {await Promise.all(apps.map(deleteApp));await server.terminate();await deleteAdmin(adminApp);}
});
