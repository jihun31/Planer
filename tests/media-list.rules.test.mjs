// 매체(채널) 목록(mediaLists) 보안 규칙 테스트
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, Timestamp } from 'firebase/firestore';

const ALICE = 'media-alice-uid', BOB = 'media-bob-uid';
const item = (id = 'm1') => ({
  id, name: '유튜브 채널', url: 'https://www.youtube.com/@x', kind: 'upload', mode: 'learn', memo: '',
  lastSeen: '2026-12-04', prevSeen: '', done: 0, total: 0, unit: '', next: '', archived: false,
});
// 종류·배움/휴식이 생기기 전(길이·집중도만 있던) 항목
const legacyItem = (id = 'old') => ({ id, name: 'Valley 강의', url: '', length: 'long', focus: 'focus', memo: '' });
const list = (extra = {}) => ({ items: [item()], updatedAt: serverTimestamp(), ...extra });

let env;
const db = uid => env.authenticatedContext(uid).firestore();
const guest = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-planer-security',
    firestore: { host: '127.0.0.1', port: 8088, rules: fs.readFileSync('firestore.rules', 'utf8') },
  });
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'mediaLists', BOB), { items: [item('b1')], updatedAt: Timestamp.now() });
  });
});
after(async () => { await env?.cleanup(); });

test('a user saves, reads, reorders and clears their own media list', async () => {
  const ref = doc(db(ALICE), 'mediaLists', ALICE);
  await assertSucceeds(setDoc(ref, list()));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(setDoc(ref, list({ items: [item('m2'), item('m1')] })));
  await assertSucceeds(updateDoc(ref, { items: [], updatedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(ref));
});

test('items with kinds, learn/rest, seen dates, progress and archive save alongside items from before they existed', async () => {
  const ref = doc(db(ALICE), 'mediaLists', ALICE);
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'mediaLists', ALICE), { items: [legacyItem()], updatedAt: Timestamp.now() });
  });
  await assertSucceeds(getDoc(ref));
  const daily = { ...item('d'), kind: 'daily', lastSeen: '2026-12-07', prevSeen: '2026-12-06' };
  const once = { ...item('o'), kind: 'once', mode: 'rest', lastSeen: '', done: 12, total: 40, unit: '강', next: '13강 매매일지', archived: true };
  await assertSucceeds(setDoc(ref, list({ items: [legacyItem(), daily, once] })));
  await assertSucceeds(setDoc(ref, list({ items: [daily, once, { ...legacyItem(), kind: 'once', mode: 'learn', length: undefined, focus: undefined }].map(entry =>
    Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined))) })));
});

test('the list keeps its shape: a list of at most 100 items, a server timestamp, no other fields', async () => {
  const ref = doc(db(ALICE), 'mediaLists', ALICE);
  await assertSucceeds(setDoc(ref, list({ items: Array.from({ length: 100 }, (_, i) => item(`m${i}`)) })));
  await assertFails(setDoc(ref, list({ items: Array.from({ length: 101 }, (_, i) => item(`m${i}`)) })));
  await assertFails(setDoc(ref, list({ items: 'not a list' })));
  await assertFails(setDoc(ref, list({ updatedAt: Timestamp.fromMillis(0) })));
  await assertFails(setDoc(ref, list({ uid: ALICE })));
  await assertFails(setDoc(ref, { items: [] }));
  await assertFails(setDoc(ref, { updatedAt: serverTimestamp() }));
});

test('nobody reads or writes another user\'s media list', async () => {
  await assertFails(getDoc(doc(db(ALICE), 'mediaLists', BOB)));
  await assertFails(setDoc(doc(db(ALICE), 'mediaLists', BOB), list()));
  await assertFails(updateDoc(doc(db(ALICE), 'mediaLists', BOB), { items: [], updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(db(ALICE), 'mediaLists', BOB)));
  await assertFails(getDoc(doc(guest(), 'mediaLists', BOB)));
  await assertFails(setDoc(doc(guest(), 'mediaLists', 'anyone'), list()));
});
