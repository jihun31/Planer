// 휴대폰 웹앱 푸시(pushUsers) 보안 규칙 테스트 (docs/web-app.md)
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, Timestamp } from 'firebase/firestore';

const ALICE = 'push-alice-uid', BOB = 'push-bob-uid';
const TOKEN_ID = 'a'.repeat(64);
const token = (extra = {}) => ({ token: 'fcm-token:abc_123', updatedAt: serverTimestamp(), ...extra });
const settings = (extra = {}) => ({ alertHour: 23, updatedAt: serverTimestamp(), ...extra });

let env;
const db = uid => env.authenticatedContext(uid).firestore();
const guest = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-planer-security',
    firestore: { host: '127.0.0.1', port: 8088, rules: fs.readFileSync('firestore.rules', 'utf8') },
  });
  await env.withSecurityRulesDisabled(async context => {
    const f = context.firestore();
    await setDoc(doc(f, 'pushUsers', BOB), { alertHour: 2, updatedAt: Timestamp.now() });
    await setDoc(doc(f, 'pushUsers', BOB, 'pushTokens', TOKEN_ID), { token: 'bob-token', updatedAt: Timestamp.now() });
  });
});
after(async () => { await env?.cleanup(); });

test('a user saves their own alert hour within 0-23 with a server timestamp', async () => {
  await assertSucceeds(setDoc(doc(db(ALICE), 'pushUsers', ALICE), settings()));
  await assertSucceeds(setDoc(doc(db(ALICE), 'pushUsers', ALICE), settings({ alertHour: 0 })));
  await assertSucceeds(getDoc(doc(db(ALICE), 'pushUsers', ALICE)));
  await assertFails(setDoc(doc(db(ALICE), 'pushUsers', ALICE), settings({ alertHour: 24 })));
  await assertFails(setDoc(doc(db(ALICE), 'pushUsers', ALICE), settings({ alertHour: -1 })));
  await assertFails(setDoc(doc(db(ALICE), 'pushUsers', ALICE), settings({ alertHour: 2.5 })));
  await assertFails(setDoc(doc(db(ALICE), 'pushUsers', ALICE), settings({ alertHour: '2' })));
  await assertFails(setDoc(doc(db(ALICE), 'pushUsers', ALICE), settings({ updatedAt: Timestamp.fromMillis(0) })));
  await assertFails(setDoc(doc(db(ALICE), 'pushUsers', ALICE), settings({ extra: true })));
  await assertFails(setDoc(doc(db(ALICE), 'pushUsers', ALICE), { updatedAt: serverTimestamp() }));
});

test('nobody reads or writes another user\'s push settings', async () => {
  await assertFails(getDoc(doc(db(ALICE), 'pushUsers', BOB)));
  await assertFails(updateDoc(doc(db(ALICE), 'pushUsers', BOB), { alertHour: 5, updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(db(ALICE), 'pushUsers', BOB)));
  await assertFails(getDoc(doc(guest(), 'pushUsers', BOB)));
  await assertFails(setDoc(doc(guest(), 'pushUsers', 'anyone'), settings()));
});

test('a user registers and removes their own device tokens', async () => {
  const ref = doc(db(ALICE), 'pushUsers', ALICE, 'pushTokens', TOKEN_ID);
  await assertSucceeds(setDoc(ref, token()));
  await assertSucceeds(setDoc(ref, token({ token: 'refreshed' })));
  await assertSucceeds(getDocs(collection(db(ALICE), 'pushUsers', ALICE, 'pushTokens')));
  await assertSucceeds(deleteDoc(ref));
});

test('device tokens must have a hashed id, a token and a server timestamp', async () => {
  const mine = id => doc(db(ALICE), 'pushUsers', ALICE, 'pushTokens', id);
  await assertFails(setDoc(mine('not-a-hash'), token()));
  await assertFails(setDoc(mine('A'.repeat(64)), token()));
  await assertFails(setDoc(mine(TOKEN_ID), token({ token: '' })));
  await assertFails(setDoc(mine(TOKEN_ID), token({ token: 'x'.repeat(4097) })));
  await assertFails(setDoc(mine(TOKEN_ID), token({ updatedAt: Timestamp.fromMillis(0) })));
  await assertFails(setDoc(mine(TOKEN_ID), token({ uid: ALICE })));
  await assertFails(setDoc(mine(TOKEN_ID), { token: 'only-token' }));
});

test('nobody reads, adds or removes tokens under another user', async () => {
  const bobs = doc(db(ALICE), 'pushUsers', BOB, 'pushTokens', TOKEN_ID);
  await assertFails(getDoc(bobs));
  await assertFails(getDocs(collection(db(ALICE), 'pushUsers', BOB, 'pushTokens')));
  await assertFails(setDoc(doc(db(ALICE), 'pushUsers', BOB, 'pushTokens', 'b'.repeat(64)), token()));
  await assertFails(deleteDoc(bobs));
  await assertFails(getDoc(doc(guest(), 'pushUsers', BOB, 'pushTokens', TOKEN_ID)));
});
