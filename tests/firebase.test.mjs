import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
const profile=name=>({name,birthDate:'1996-04-20',bio:'Rispetto e consenso.',city:'Osimo',gender:'Non binario',intentions:['Solo se c’è intesa'],avatarId:'violet',visible:true,acceptCommunity:true,acceptMatching:true});
const denied=e=>['permission-denied','unauthenticated','failed-precondition','invalid-argument'].includes(e.code);
const deniedByRules = error => error.code === 'permission-denied';

test('Firebase direct: real SDK, Auth tokens, Rules and offline administration', {timeout:180000}, async t=>{
 const adminApp=initializeAdmin({projectId:'demo-easy-d8'},'integration-admin');
 const authServer=adminAuth(adminApp), server=adminDb(adminApp), apps=[];
 for(const c of await server.listCollections()) await server.recursiveDelete(c);
 function browserClient(name) {
  const app=initializeApp({projectId:'demo-easy-d8',apiKey:'demo-api-key',authDomain:'demo-easy-d8.firebaseapp.com',appId:'demo-app-id'},name);apps.push(app);
  const auth=getAuth(app);connectAuthEmulator(auth,`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`,{disableWarnings:true});
  const db=getFirestore(app),[host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');connectFirestoreEmulator(db,host,Number(port));
  return {app,auth,db,call:createOperations({auth,db})};
 }
 async function client(name,verified=true,signIn=true,invited=true){
  const uid=`test-${name}`,email=`${name}@example.test`,password='EasyD8-Local-Only-Password!';
  await authServer.createUser({uid,email,password,emailVerified:verified});
  if (invited) await server.doc(`betaInvites/${uid}`).set({active:true});
  const browser = browserClient(name);
  const {auth,call} = browser;
  if(signIn)await signInWithEmailAndPassword(auth,email,password);
  if(signIn && verified && invited)await call('initializeAccount');
  return{uid,email,password,...browser};
 }
 function matchFeed(client) {
  return query(collection(client.db,'matches'),where('members','array-contains',client.uid),where('schemaVersion','==',3),orderBy('updatedAt','desc'),limit(100));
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
   const batch=writeBatch(minor.db);await rawBudget(minor,batch,'profile','profile');const {birthDate:_,acceptCommunity:__,acceptMatching:___,...fields}=profile('Minor');
   batch.update(doc(minor.db,'accounts',minor.uid),{birthDate:Timestamp.fromDate(new Date('2015-01-01T00:00:00Z')),profileComplete:true,status:'active',communityVersion:'2',communityAcceptedAt:serverTimestamp(),matchingConsent:{version:'1',acceptedAt:serverTimestamp(),withdrawnAt:null},updatedAt:serverTimestamp()});
   batch.set(doc(minor.db,'profiles',minor.uid),{...fields,schemaVersion:3,age:30,status:'active',verified:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});await assert.rejects(batch.commit(),deniedByRules);
  });
  for(const[c,name]of[[alice,'Alice'],[bob,'Bob'],[mallory,'Mallory']])await c.call('saveProfile',profile(name));
  await t.test('profiles, preferences and saved data survive logout/login',async()=>{
   await alice.call('saveFilters',{ageMin:21,ageMax:45,gender:'Tutti',city:'Osimo',intentions:[]});await alice.call('setSaved',{targetUid:bob.uid,saved:true});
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
  await t.test('discovery shares exact eligible slots without exposing the invitation roster',async()=>{
   const directory = doc(alice.db,'betaDirectory','current');
   const roster = [alice.uid,bob.uid,mallory.uid,moderator.uid];
   await server.doc('betaDirectory/current').set({uids:roster});
   for (const [index, uid] of roster.entries()) await server.doc(`betaDiscoverySlots/${index + 1}`).set({uid});
   const slot = doc(bob.db,'betaDiscoverySlots','1');
   const revision = doc(bob.db,'betaDiscovery','current');
   const first = (await getDoc(revision)).get('updatedAt');
   assert.deepEqual((await getDoc(slot)).data(), {uid:alice.uid});
   await assert.rejects(getDoc(directory), deniedByRules);
   await assert.rejects(updateDoc(directory, {uids:[alice.uid]}), deniedByRules);
   await assert.rejects(getDocs(collection(bob.db,'betaDiscoverySlots')), deniedByRules);
   await assert.rejects(getDoc(doc(bob.db,'betaDiscoverySlots','4')), deniedByRules);
   await assert.rejects(getDoc(doc(bob.db,'betaDiscoverySlots','20')), deniedByRules);
   await assert.rejects(getDocs(collection(alice.db,'profiles')),deniedByRules);
   assert.equal((await getDoc(doc(bob.db,'profiles',alice.uid))).get('avatarId'),'violet');
   await alice.call('setProfileVisibility',{visible:false});
   await assert.rejects(getDoc(slot),deniedByRules);
   await assert.rejects(getDoc(doc(bob.db,'profiles',alice.uid)),denied);
   assert.ok(!(await getDoc(revision)).get('updatedAt').isEqual(first));
   const q=query(collection(bob.db,'profiles'),where('status','==','active'),where('visible','==',true),where('age','>=',18),where('age','<=',99),limit(50));
   await assert.rejects(getDocs(q), deniedByRules);
   await alice.call('setProfileVisibility',{visible:true});
   assert.equal((await getDoc(slot)).get('uid'),alice.uid);
  });
  await t.test('filter changes in another session retain the newest profile visibility', async () => {
   const otherTab = browserClient('alice-other-tab');
   await signInWithEmailAndPassword(otherTab.auth, alice.email, alice.password);
   const old = (await getDoc(doc(otherTab.db,'accounts',alice.uid))).get('preferences');
   const { visible: _, ...filters } = old;
   await alice.call('setProfileVisibility',{visible:false});
   await otherTab.call('saveFilters',{...filters,city:'Ancona'});
   assert.equal((await server.doc(`accounts/${alice.uid}`).get()).get('preferences.visible'),false);
   assert.equal((await server.doc(`profiles/${alice.uid}`).get()).get('visible'),false);
   await assert.rejects(getDoc(doc(bob.db,'betaDiscoverySlots','1')),deniedByRules);
   await alice.call('setProfileVisibility',{visible:true});
  });
  await t.test('protected profile writes reject external links and unknown avatars',async()=>{
   for (const fields of [{imageUrl:'https://example.test/portrait.png'}, {avatarId:'https://example.test/portrait.png'}]) {
    const batch = writeBatch(alice.db);
    await rawBudget(alice,batch,'profile','profile');
    batch.update(doc(alice.db,'profiles',alice.uid),{...fields,updatedAt:serverTimestamp()});
    await assert.rejects(batch.commit(),deniedByRules);
   }
  });
  let matchId;
  await t.test('unilateral interests cannot create forged matches; reciprocal interests create one',async()=>{
   assert.equal((await alice.call('likeProfile',{targetUid:bob.uid})).matched,false);assert.equal((await server.collection('matches').get()).size,0);
   await assert.rejects(getDoc(doc(bob.db,'likes',`${alice.uid}~${bob.uid}`)),deniedByRules);
   const id=[alice.uid,bob.uid].sort().join('~');
   await assert.rejects(setDoc(doc(alice.db,'matches',id),{members:[alice.uid,bob.uid].sort(),schemaVersion:3,status:'active',lastMessageId:'',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}),deniedByRules);
   const result=await bob.call('likeProfile',{targetUid:alice.uid});assert.equal(result.matched,true);matchId=result.matchId;assert.equal((await server.collection('matches').get()).size,1);
   assert.equal((await getDoc(doc(bob.db,'likes',`${alice.uid}~${bob.uid}`))).get('fromUid'),alice.uid);
  });
  await t.test('concurrent reciprocal interests complete one canonical match in either order',async()=>{
   for (const round of [1,2,3,4]) {
    const first = await client(`concurrent-first-${round}`);
    const second = await client(`concurrent-second-${round}`);
    try {
     await first.call('saveProfile',profile('First'));
     await second.call('saveProfile',profile('Second'));
     const ordered = round % 2 ? [[first,second],[second,first]] : [[second,first],[first,second]];
     const results = await Promise.allSettled(ordered.map(([actor,other]) => actor.call('likeProfile',{targetUid:other.uid})));
     for (const result of results) if (result.status === 'rejected') throw result.reason;
     assert.ok(results.some(result => result.status === 'fulfilled' && result.value.matched));
     const id = [first.uid,second.uid].sort().join('~');
     assert.deepEqual((await server.doc(`matches/${id}`).get()).get('members'),[first.uid,second.uid].sort());
     assert.equal((await first.call('likeProfile',{targetUid:second.uid})).matchId,id);
     assert.equal((await second.call('likeProfile',{targetUid:first.uid})).matchId,id);
    } finally {
     await Promise.all([first,second].map(actor => server.doc(`betaInvites/${actor.uid}`).delete()));
    }
   }
  });
  await t.test('recorded interests can finish an interrupted match without writing another interest', async () => {
    const first = await client('resume-first');
    const second = await client('resume-second');
    try {
      await first.call('saveProfile', profile('First'));
      await second.call('saveProfile', profile('Second'));
      assert.equal((await second.call('completeMatch', { targetUid: first.uid })).matched, false);
      assert.equal((await server.doc(`likes/${second.uid}~${first.uid}`).get()).exists, false);
      assert.equal((await first.call('likeProfile', { targetUid: second.uid })).matched, false);

      // Fixture for the state after the second interest was committed and the browser stopped.
      await server.doc(`likes/${second.uid}~${first.uid}`).set({
        fromUid: second.uid, toUid: first.uid, createdAt: FieldValue.serverTimestamp(),
      });
      const id = [first.uid, second.uid].sort().join('~');
      const ref = server.doc(`matches/${id}`);
      assert.equal((await ref.get()).exists, false);
      const results = await Promise.all([
        first.call('completeMatch', { targetUid: second.uid }),
        second.call('completeMatch', { targetUid: first.uid }),
      ]);
      assert.deepEqual(results.map(result => result.matchId), [id, id]);
      assert.deepEqual((await ref.get()).get('members'), [first.uid, second.uid].sort());
    } finally {
      await Promise.all([first, second].map(actor => server.doc(`betaInvites/${actor.uid}`).delete()));
    }
  });
  await t.test('messages are persistent, participant-only and idempotent',async()=>{
   const msg={matchId,messageId:'message-id-alice-0001',text:'Ciao, conosciamoci con rispetto.'};await alice.call('sendMessage',msg);await alice.call('sendMessage',msg);
   assert.equal((await server.collection(`matches/${matchId}/messages`).get()).size,1);assert.equal((await getDoc(doc(bob.db,'matches',matchId,'messages',msg.messageId))).get('text'),msg.text);
   const match = (await getDocs(matchFeed(bob))).docs.find(item => item.id === matchId);
   assert.equal(match.get('lastMessage'), undefined);
   assert.equal(match.get('memberProfiles'), undefined);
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
    await assert.rejects(getDoc(doc(client.db,'likes',`${peer.uid}~${client.uid}`)), deniedByRules);
    await assert.rejects(getDoc(doc(client.db,'profiles',peer.uid)), deniedByRules);
    await assert.rejects(getDoc(doc(client.db,'matches',matchId)), deniedByRules);
    await assert.rejects(getDoc(doc(client.db,'matches',matchId,'messages','message-id-alice-0001')), deniedByRules);
    await assert.rejects(getDocs(query(collection(client.db,'matches',matchId,'messages'),limit(100))), deniedByRules);
    await assert.rejects(client.call('sendMessage',{matchId,messageId:'blocked-message-0001',text:'Blocked'}), deniedByRules);
    await assert.rejects(client.call('likeProfile',{targetUid:peer.uid}), deniedByRules);
    const match = (await getDocs(matchFeed(client))).docs.find(item => item.id === matchId);
    assert.equal(match.get('memberProfiles'), undefined);
   }
   await bob.call('reportMessage',{matchId,messageId:'message-id-alice-0001',targetUid:alice.uid,category:'content',reason:'Contenuto sintetico per il collaudo.'});
   const reportId = `${matchId}~message-id-alice-0001~${bob.uid}`;
   await assert.rejects(getDoc(doc(alice.db,'reports',reportId)),deniedByRules);
   await assert.rejects(alice.call('blockProfile',{targetUid:bob.uid,blocked:false}),denied);
   await bob.call('blockProfile',{targetUid:alice.uid,blocked:false});await bob.call('sendMessage',{matchId,messageId:'unblocked-message-001',text:'Ora possiamo parlare.'});
  });
  await t.test('reports cannot be forged or spammed by bypassing browser checks',async()=>{
   const reporter=await client('reporter');await reporter.call('saveProfile',profile('Reporter'));
   const batch=writeBatch(reporter.db);await rawBudget(reporter,batch,'reports','first');for(const id of['first','second'])batch.set(doc(reporter.db,'reports',id),{fromUid:reporter.uid,targetUid:alice.uid,category:'other',reason:'Segnalazione di prova.',status:'open',createdAt:serverTimestamp()});await assert.rejects(batch.commit(),denied);
   await assert.rejects(reporter.call('reportMessage',{matchId,messageId:'message-id-alice-0001',targetUid:alice.uid,category:'content',reason:''}),deniedByRules);
   for(let i=0;i<5;i++)await reporter.call('reportProfile',{targetUid:alice.uid,category:'other',reason:'Segnalazione fittizia di test.'});
   await assert.rejects(reporter.call('reportProfile',{targetUid:alice.uid,category:'other',reason:'Oltre il limite di test.'}),e=>e.code==='resource-exhausted');
   await assert.rejects(setDoc(doc(reporter.db,'rateLimits',reporter.uid,'actions','reports'),{count:1,windowStartedAt:serverTimestamp(),operationId:'bypass',updatedAt:serverTimestamp()}),denied);
  });
  await t.test('a rate-limit window resets only after its server-side expiry',async()=>{
   await server.doc('rateLimits/test-reporter/actions/reports').update({windowStartedAt:AdminTimestamp.fromMillis(Date.now()-61000)});
   const reporterAuth=getAuth(apps.find(app=>app.name==='reporter'));const reporterDb=getFirestore(apps.find(app=>app.name==='reporter'));await createOperations({auth:reporterAuth,db:reporterDb})('reportProfile',{targetUid:alice.uid,category:'other',reason:'Nuova finestra di prova.'});assert.equal((await server.doc('rateLimits/test-reporter/actions/reports').get()).get('count'),1);
  });
  await t.test('admin requires trusted Auth claim plus current Firestore role',async()=>{
   for(const[name,data]of[['adminListReports',{}],['adminGetUser',{targetUid:bob.uid}],['adminSetStatus',{targetUid:bob.uid,blocked:true,reason:'Forged role'}]])await assert.rejects(alice.call(name,data),denied);
   await authServer.setCustomUserClaims(mallory.uid,{admin:true});await mallory.auth.currentUser.getIdToken(true);await assert.rejects(getDocs(query(collection(mallory.db,'accounts'),limit(25))),denied);
   await run(process.execPath,['admin-tools/scripts/set-admin.mjs','--project','demo-easy-d8','--email',moderator.email,'--emulator'],{cwd:process.cwd(),env:process.env});await moderator.auth.currentUser.getIdToken(true);
   await assert.rejects(getDoc(doc(moderator.db,'accounts',bob.uid)),deniedByRules);
   await assert.rejects(getDocs(query(collection(moderator.db,'accounts'),limit(25))),deniedByRules);
   const detail=await moderator.call('adminGetUser',{targetUid:alice.uid});
   assert.deepEqual(Object.keys(detail).sort(),['deletion','profile','reports','uid']);
   assert.equal(detail.reports.length,7);
   await assert.rejects(getDoc(doc(moderator.db,'matches',matchId,'messages','unblocked-message-001')),deniedByRules);
  });
  await t.test('moderation can inspect and hide only the exact reported message', async () => {
   const messageId = 'message-id-alice-0001';
   const reportId = `${matchId}~${messageId}~${bob.uid}`;
   const original = (await server.doc(`reports/${reportId}`).get()).data();
   assert.match(original.caseReference, /^[0-9a-f-]{36}$/);
   assert.equal(original.caseReference.includes(bob.uid), false);
   const duplicate = await bob.call('reportMessage',{matchId,messageId,targetUid:alice.uid,category:'other',reason:'Secondo invio.'});
   assert.deepEqual(duplicate,{caseReference:original.caseReference,status:'open',alreadyReported:true});
   await assert.rejects(getDoc(doc(bob.db,'reports',reportId)),deniedByRules);
   await assert.rejects(getDoc(doc(alice.db,'reportReceipts',reportId)),deniedByRules);
   const receipt = doc(bob.db,'reportReceipts',reportId);
   assert.deepEqual((await getDoc(receipt)).data(),{fromUid:bob.uid,caseReference:original.caseReference,status:'open'});
   const lookup = (await moderator.call('adminFindReport',{caseReference:original.caseReference})).report;
   assert.equal(lookup.id,reportId);
   const activeQueue = await moderator.call('adminListReports',{category:'content'});
   assert.deepEqual(activeQueue.reports.map(item=>item.id),[reportId]);
   const report = await moderator.call('adminReadReportMessage',{reportId});
   assert.match(report.message.text, /Ciao/);
   await assert.rejects(updateDoc(doc(moderator.db,'matches',matchId,'messages','unblocked-message-001'),
    {text:'',hiddenAt:serverTimestamp()}),deniedByRules);
   await moderator.call('adminResolveReport',{reportId,status:'resolved',resolution:'Oscuramento del messaggio di prova.',hideMessage:true});
   const hidden = (await getDoc(doc(alice.db,'matches',matchId,'messages',messageId))).data();
   assert.equal(hidden.text, '');
   assert.ok(hidden.hiddenAt);
   assert.equal('hiddenReportId' in hidden, false);
   assert.equal((await moderator.call('adminReadReportMessage',{reportId})).message, null);
   assert.equal((await moderator.call('adminFindReport',{caseReference:original.caseReference})).report.status,'resolved');
   assert.equal((await moderator.call('adminFindReport',{caseReference:original.caseReference})).report.reviewedBy,moderator.uid);
   assert.deepEqual((await getDoc(receipt)).data(),{fromUid:bob.uid,caseReference:original.caseReference,status:'resolved'});
   assert.equal((await bob.call('reportMessage',{matchId,messageId,targetUid:alice.uid,category:'other',reason:''})).status,'resolved');
   assert.deepEqual((await moderator.call('adminListReports',{category:'content'})).reports,[]);
  });
  await t.test('moderator can block and unblock a known UID with no completed profile',async()=>{
   const subject = await client('pending-moderation');
   const detail = await moderator.call('adminGetUser',{targetUid:subject.uid});
   assert.deepEqual(detail,{uid:subject.uid,profile:null,reports:[],deletion:null});
   await moderator.call('adminSetStatus',{targetUid:subject.uid,blocked:true,reason:'Blocco di collaudo.'});
   assert.equal((await getDoc(doc(subject.db,'accounts',subject.uid))).get('status'),'blocked');
   await moderator.call('adminSetStatus',{targetUid:subject.uid,blocked:false,reason:'Sblocco di collaudo.'});
   assert.equal((await getDoc(doc(subject.db,'accounts',subject.uid))).get('status'),'pending');
  });
  await t.test('admin blocks app access immediately with an existing Auth session, then unblocks',async()=>{
   await moderator.call('adminSetStatus',{targetUid:bob.uid,blocked:true,reason:'Blocco di prova motivato.'});assert.equal((await authServer.getUser(bob.uid)).disabled,false);
   await assert.rejects(getDoc(doc(bob.db,'profiles',alice.uid)),denied);await assert.rejects(bob.call('sendMessage',{matchId,messageId:'global-block-msg-0001',text:'Blocked'}),denied);
   await assert.rejects(bob.call('saveFilters',{ageMin:18,ageMax:99,gender:'Tutti',city:'',intentions:[]}),denied);
   await bob.call('initializeAccount');assert.equal((await getDoc(doc(bob.db,'accounts',bob.uid))).get('status'),'blocked');
   await moderator.call('adminSetStatus',{targetUid:bob.uid,blocked:false,reason:'Sblocco di prova motivato.'});
   assert.equal((await getDoc(doc(bob.db,'accounts',bob.uid))).get('status'),'pending');
   await bob.call('initializeAccount');
   await bob.call('sendMessage',{matchId,messageId:'global-unblock-msg-01',text:'Sbloccato.'});
   await assert.rejects(moderator.call('adminSetStatus',{targetUid:moderator.uid,blocked:true,reason:'Self block'}),denied);
  });
  await t.test('stale admin claims cannot bypass role revocation',async()=>{
   const reports = () => getDocs(query(collection(moderator.db,'reports'),limit(5)));
   assert.ok((await reports()).size);
   await server.doc(`accounts/${moderator.uid}`).update({role:'user'});
   await assert.rejects(reports(),deniedByRules);
   await server.doc(`accounts/${moderator.uid}`).update({role:'admin'});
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
   assert.equal((await profile.get()).get('visible'), false);
   await bob.call('initializeAccount');
   assert.equal((await profile.get()).get('visible'), true);
  });
  await t.test('closing a match ends chat without reopening it on repeated likes', async () => {
   const first = await client('close-first');
   const second = await client('close-second');
   await first.call('saveProfile',profile('First'));
   await second.call('saveProfile',profile('Second'));
   await first.call('likeProfile',{targetUid:second.uid});
   const {matchId} = await second.call('likeProfile',{targetUid:first.uid});
   await first.call('closeMatch',{matchId});
   assert.equal((await getDocs(matchFeed(second))).docs.find(item => item.id === matchId).get('status'),'closed');
   await assert.rejects(second.call('sendMessage',{matchId,messageId:'closed-message-0001',text:'Hi'}),denied);
   assert.deepEqual(await second.call('likeProfile',{targetUid:first.uid}),{matched:false,matchId:null,closed:true});
  });
  await t.test('withdrawal during a moderation block keeps the profile unavailable after unblock', async () => {
   const blocked = await client('blocked-consent');
   await blocked.call('saveProfile',profile('Blocked consent'));
   await moderator.call('adminSetStatus',{targetUid:blocked.uid,blocked:true,reason:'Blocco sintetico temporaneo.'});
   await blocked.call('withdrawMatchingConsent');
   const withdrawn = (await server.doc(`accounts/${blocked.uid}`).get()).data();
   assert.equal(withdrawn.status,'blocked');
   assert.ok(withdrawn.matchingConsent.withdrawnAt);
   await moderator.call('adminSetStatus',{targetUid:blocked.uid,blocked:false,reason:'Ripristino sintetico.'});
   assert.equal((await server.doc(`accounts/${blocked.uid}`).get()).get('status'),'pending');
   assert.equal((await server.doc(`profiles/${blocked.uid}`).get()).get('visible'),false);
   await assert.rejects(getDoc(doc(bob.db,'profiles',blocked.uid)),deniedByRules);
  });
  await t.test('consent withdrawal hides a profile and allows private rights requests', async () => {
   const c = await client('rights');
   await c.call('saveProfile',profile('Rights'));
   await server.doc('betaDiscoverySlots/20').set({uid:c.uid});
   const slot = doc(alice.db,'betaDiscoverySlots','20');
   await c.call('likeProfile',{targetUid:alice.uid});
   const match = await alice.call('likeProfile',{targetUid:c.uid});
   assert.equal((await getDoc(slot)).get('uid'),c.uid);
   await c.call('withdrawMatchingConsent');
   const data = (await getDoc(doc(c.db,'accounts',c.uid))).data();
   assert.equal(data.status,'pending');
   assert.ok(data.matchingConsent.withdrawnAt);
   await assert.rejects(getDoc(slot),deniedByRules);
   await assert.rejects(getDoc(doc(alice.db,'likes',`${c.uid}~${alice.uid}`)),deniedByRules);
   await assert.rejects(getDoc(doc(alice.db,'matches',match.matchId)),deniedByRules);
   await assert.rejects(getDoc(doc(alice.db,'profiles',c.uid)),deniedByRules);
   await assert.rejects(c.call('likeProfile',{targetUid:alice.uid}),denied);
   await c.call('requestDataExport');
   await c.call('requestDataExport');
   assert.equal((await getDoc(doc(c.db,'privacyRequests',c.uid))).get('status'),'open');
   await assert.rejects(getDoc(doc(alice.db,'privacyRequests',c.uid)),deniedByRules);
   await c.call('saveProfile',profile('Rights'));
   assert.equal((await getDoc(doc(c.db,'accounts',c.uid))).get('matchingConsent.withdrawnAt'),null);
   assert.equal((await getDoc(slot)).get('uid'),c.uid);
   assert.equal((await getDoc(doc(alice.db,'matches',match.matchId))).get('status'),'active');
   await c.call('requestAccountDeletion');
   await c.call('requestAccountDeletion');
   assert.equal((await getDoc(doc(c.db,'deletionJobs',c.uid))).get('status'),'queued');
   assert.equal((await server.doc(`profiles/${c.uid}`).get()).get('visible'),false);
   await assert.rejects(getDoc(doc(c.db,'profiles',alice.uid)),deniedByRules);
   await run(process.execPath,['admin-tools/scripts/privacy-export.mjs','--project','demo-easy-d8','--emulator','--uid',c.uid,'--close','--resolution','withdrawn','--apply']);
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
  await t.test('cleanup rejects ambiguous selection and skips an inconsistent job while completing valid jobs', async () => {
   const inconsistent = await client('cleanup-inconsistent');
   const valid = await client('cleanup-valid');
   const otherJob = server.doc(`deletionJobs/${inconsistent.uid}`);
   const validJob = server.doc(`deletionJobs/${valid.uid}`);
   const command = ['admin-tools/scripts/cleanup.mjs', '--project', 'demo-easy-d8', '--emulator', '--all', '--apply'];
   try {
    await otherJob.set({ targetUid: inconsistent.uid, requestedBy: inconsistent.uid, status: 'queued', attempts: 0 });
    await valid.call('requestAccountDeletion');
    await assert.rejects(run(process.execPath, [...command, '--target', valid.uid]), error => /un solo selettore/.test(error.stderr));
    assert.equal((await validJob.get()).get('status'), 'queued');
    await assert.rejects(run(process.execPath, command), error => {
     assert.equal(error.code, 1);
     assert.match(error.stderr, /non corrisponde a un account in eliminazione/);
     assert.match(error.stdout, /Completati 1, rinviati 0, da verificare 1/);
     const inconsistentIndex = error.stdout.indexOf(inconsistent.uid);
     assert.ok(inconsistentIndex >= 0 && inconsistentIndex < error.stdout.indexOf(valid.uid));
     return true;
    });
    assert.equal((await otherJob.get()).get('status'), 'queued');
    assert.equal((await otherJob.get()).get('attempts'), 0);
    assert.ok(await authServer.getUser(inconsistent.uid));
    assert.equal((await validJob.get()).get('status'), 'complete');
    await assert.rejects(authServer.getUser(valid.uid), error => error.code === 'auth/user-not-found');
   } finally {
    await otherJob.delete();
    await server.doc(`betaInvites/${inconsistent.uid}`).delete();
   }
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
   const messageId = 'legacy-report-msg-001';
   const reportId = `${legacyMatch}~${messageId}~${alice.uid}`;
   const legacyReport = server.doc(`reports/${reportId}`);
   const receipt = doc(alice.db,'reportReceipts',reportId);
   await legacyReport.set({ fromUid:alice.uid,targetUid:id,matchId:legacyMatch,messageId,status:'dismissed',
    reviewedBy:moderator.uid,resolution:'Nota interna del caso sintetico',reviewedAt:FieldValue.serverTimestamp() });
   const args=['admin-tools/scripts/migrate.mjs','--project','demo-easy-d8','--emulator'];await run(process.execPath,args,{env:process.env});assert.equal((await server.doc(`accounts/${id}`).get()).get('birthDate'),'1996-04-20');await run(process.execPath,[...args,'--apply'],{env:process.env});const a=(await server.doc(`accounts/${id}`).get()).data();assert.equal(a.schemaVersion,2);assert.equal(a.birthDate.toDate().toISOString().slice(0,10),'1996-04-20');assert.equal((await server.doc(`profiles/${id}`).get()).get('name'),'Legacy');assert.equal((await server.doc(`matches/${legacyMatch}`).get()).get('status'),'active');
   const migratedReceipt = (await getDoc(receipt)).data();
   assert.deepEqual(Object.keys(migratedReceipt).sort(),['caseReference','fromUid','status']);
   assert.equal(migratedReceipt.status,'dismissed');
   assert.equal((await legacyReport.get()).get('resolution'),'Nota interna del caso sintetico');
   assert.deepEqual(await alice.call('reportMessage',{matchId:legacyMatch,messageId,targetUid:id,category:'other',reason:''}),
    {caseReference:migratedReceipt.caseReference,status:'dismissed',alreadyReported:true});
   await run(process.execPath,[...args,'--apply'],{env:process.env});
   assert.deepEqual((await getDoc(receipt)).data(),migratedReceipt);
   await server.doc(`betaInvites/${id}`).set({active:true});
   const c=await client('legacy-container',true,false);await signInWithEmailAndPassword(c.auth,'legacy@example.test','Local-Only-Password!');await c.call('initializeAccount');
   assert.equal((await getDoc(doc(c.db,'accounts',id))).get('status'),'pending');
   await c.call('saveProfile',profile('Legacy'));
   await c.call('blockProfile',{targetUid:alice.uid,blocked:false});
   await assert.rejects(getDocs(query(collection(c.db,'matches'),where('members','array-contains',id),limit(100))),deniedByRules);
   assert.ok((await getDocs(matchFeed({...c,uid:id}))).docs.some(match => match.id === legacyMatch));
   assert.equal((await server.doc(`matches/${legacyMatch}`).get()).get('memberProfiles'),undefined);
   await c.call('sendMessage',{matchId:legacyMatch,messageId:'migrated-message-0001',text:'Dopo la migrazione.'});assert.equal((await server.doc(`matches/${legacyMatch}/messages/migrated-message-0001`).get()).get('text'),'Dopo la migrazione.');
  });
  await t.test('a verified external export can precede queued deletion, reserves one writer, and releases deletion on delivery', async () => {
   const subject = await client('privacy-owner');
   await subject.call('saveProfile', profile('Privacy owner'));
   const ownReceipt = await subject.call('reportProfile', {
    targetUid: alice.uid, category: 'other', reason: 'Dettaglio sintetico non esportato con la ricevuta.',
   });
   await subject.call('requestAccountDeletion');
   const privacy = server.doc(`privacyRequests/${subject.uid}`);
   const job = server.doc(`deletionJobs/${subject.uid}`);
   const invoke = (script, ...flags) => run(process.execPath, [`admin-tools/scripts/${script}.mjs`, '--project', 'demo-easy-d8', '--emulator', ...flags]);
   const cleanup = () => invoke('cleanup', '--target', subject.uid, '--apply');
   const register = (...flags) => invoke('privacy-export', '--uid', subject.uid, '--register', ...flags);
   await assert.rejects(subject.call('requestDataExport'), deniedByRules);
   await register();
   assert.equal((await privacy.get()).exists, false);
   await job.update({ status: 'processing', owner: 'synthetic-active-lease', leaseExpiresAt: AdminTimestamp.fromMillis(Date.now() + 60_000) });
   await assert.rejects(register('--apply'), error => /Lo stato corrente non consente questa azione/.test(error.stderr));
   assert.equal((await privacy.get()).exists, false);
   await job.update({ status: 'queued', owner: FieldValue.delete(), leaseExpiresAt: FieldValue.delete() });
   await register('--apply');
   assert.equal((await privacy.get()).get('status'), 'open');
   await assert.rejects(cleanup(), error => /attesa/.test(error.stdout));
   await assert.rejects(invoke('set-admin', '--email', subject.email), error => /Account in eliminazione/.test(error.stderr));
   assert.equal((await job.get()).get('status'), 'queued');
   assert.equal((await server.doc(`accounts/${subject.uid}`).get()).get('role'), 'user');
   assert.ok(await authServer.getUser(subject.uid));
   const caseReference = randomUUID();
   const report = server.doc('reports/privacy-owner-report');
   const index = server.doc(`reportReferences/${caseReference}`);
   const reportReceipt = server.doc(`reportReceipts/${report.id}`);
   await report.set({ fromUid: alice.uid, targetUid: subject.uid, caseReference, status: 'open' });
   await index.set({ reportId: report.id, fromUid: alice.uid });
   await reportReceipt.set({ fromUid: alice.uid, caseReference, status: 'open' });
   const local = await mkdtemp(join(tmpdir(), 'easyd8-privacy-'));
   try {
    const outputs = ['first.json', 'second.json'].map(name => join(local, name));
    const results = await Promise.allSettled(outputs.map(output => invoke('privacy-export', '--uid', subject.uid, '--output', output, '--apply')));
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const files = await readdir(local);
    assert.equal(files.length, 1);
    const file = join(local, files[0]);
    if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600);
    const exported = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(exported.identity.uid, subject.uid);
    assert.deepEqual(exported.reportReceipts, [{ caseReference: ownReceipt.caseReference, status: 'open' }]);
    assert.equal((await privacy.get()).get('status'), 'generated');
    assert.equal((await privacy.get()).get('deliveredAt'), undefined);
    await assert.rejects(cleanup(), error => /attesa/.test(error.stdout));
    await invoke('privacy-export', '--uid', subject.uid, '--delivered', '--apply');
    assert.ok((await privacy.get()).get('deliveredAt'));
    await cleanup();
    assert.equal((await privacy.get()).exists, false);
    assert.equal((await report.get()).exists, false);
    assert.equal((await index.get()).exists, false);
    assert.equal((await reportReceipt.get()).exists, false);
    assert.deepEqual(Object.keys((await job.get()).data()).sort(), ['completedAt', 'createdAt', 'status']);
    await assert.rejects(authServer.getUser(subject.uid), error => error.code === 'auth/user-not-found');
   } finally { await rm(local, { recursive: true, force: true }); }
  });
  await t.test('privacy retention is preview-first and leaves unresolved rights and holds intact', async () => {
   const old = AdminTimestamp.fromMillis(Date.now() - 100 * 86_400_000);
   const caseReference = randomUUID();
   const report = server.doc('reports/expired-privacy-report');
   const index = server.doc(`reportReferences/${caseReference}`);
   const reportReceipt = server.doc(`reportReceipts/${report.id}`);
   const hold = server.doc('caseHolds/retention-check');
   const audit = server.doc('adminAudit/legacy-reason');
   const legacy = server.doc('privacyRequests/legacy-undelivered');
   const confirmed = server.doc('privacyRequests/delivered-old');
   const batch = server.batch();
   batch.set(report, { status: 'resolved', reviewedAt: old, caseReference });
   batch.set(index, { reportId: report.id, fromUid: alice.uid });
   batch.set(reportReceipt, { fromUid: alice.uid, caseReference, status: 'resolved' });
   batch.set(hold, { note: 'Nota fittizia per la prova', reviewAt: old });
   batch.set(audit, { reason: 'Dettaglio fittizio precedente', createdAt: FieldValue.serverTimestamp() });
   batch.set(legacy, { status: 'complete', completedAt: old, updatedAt: old });
   batch.set(confirmed, { status: 'complete', deliveredAt: old, updatedAt: old });
   await batch.commit();
   const args = ['admin-tools/scripts/privacy-retention.mjs', '--project', 'demo-easy-d8', '--emulator'];
   await run(process.execPath, args);
   assert.ok((await report.get()).exists);
   await run(process.execPath, [...args, '--apply']);
   assert.equal((await report.get()).exists, false);
   assert.equal((await index.get()).exists, false);
   assert.equal((await reportReceipt.get()).exists, false);
   assert.ok((await hold.get()).exists);
   assert.ok((await audit.get()).exists);
   assert.equal((await audit.get()).get('reason'), undefined);
   assert.ok((await legacy.get()).exists);
   assert.equal((await confirmed.get()).exists, false);
  });
 } finally {await Promise.all(apps.map(deleteApp));await server.terminate();await deleteAdmin(adminApp);}
});
