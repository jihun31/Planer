// 친구 그룹 벌금 고치기·지우기(fineAdjustments) Firestore 보안 규칙 테스트
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { fineAdjustmentDoc } from '../src/features/groups/groupWrites.mjs';
import { MAX_FINE_ADJUST } from '../src/features/groups/groupSettlement.mjs';

const ALICE = 'fa-alice-uid';
const BOB = 'fa-bob-uid';
const LEFT = 'fa-left-uid';
const STRANGER = 'fa-stranger-uid';
const GROUP_ID = 'fg-fines-1';
const EVENT_ID = `settle_2026-11-21_${ALICE}`;

let env;
const db = (uid) => env.authenticatedContext(uid).firestore();
const adjRef = (store, id = EVENT_ID) => doc(store, 'friendGroups', GROUP_ID, 'fineAdjustments', id);
const write = (uid, amount, id = EVENT_ID, patch = {}) =>
  setDoc(adjRef(db(uid), id), { ...fineAdjustmentDoc(amount, serverTimestamp()), ...patch });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-planer-security',
    firestore: { host: '127.0.0.1', port: 8088, rules: fs.readFileSync('firestore.rules', 'utf8') },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const s = ctx.firestore();
    await setDoc(doc(s, 'friendGroups', GROUP_ID), { name: '벌금방', ownerUid: ALICE, memberUids: [ALICE, BOB] });
    await setDoc(doc(s, 'friendGroups', GROUP_ID, 'members', LEFT), { uid: LEFT, displayName: LEFT, status: 'left' });
  });
});
after(async () => { await env?.cleanup(); });

test('벌금 고치기·지우기: 그룹 멤버 누구나(방장이 아니어도) 다른 멤버 벌금도 고친다', async () => {
  // 방장이 아닌 밥이 앨리스 벌금을 고치고, 다시 고치고, 지운다(0)
  await assertSucceeds(write(BOB, 1000));
  await assertSucceeds(write(BOB, 5000));
  await assertSucceeds(write(ALICE, 0));
  await assertSucceeds(write(ALICE, MAX_FINE_ADJUST));
  await assertSucceeds(getDoc(adjRef(db(BOB))));
  await assertSucceeds(getDocs(collection(db(ALICE), 'friendGroups', GROUP_ID, 'fineAdjustments')));
});

test('벌금 고치기: 멤버가 아니면 읽기·쓰기 불가, 형식이 틀리면 거절', async () => {
  await assertFails(write(STRANGER, 1000));
  await assertFails(write(LEFT, 1000));
  await assertFails(getDoc(adjRef(db(STRANGER))));
  await assertFails(getDocs(collection(db(STRANGER), 'friendGroups', GROUP_ID, 'fineAdjustments')));

  await assertFails(write(ALICE, -1));
  await assertFails(write(ALICE, 1.5));
  await assertFails(write(ALICE, '3000'));
  await assertFails(write(ALICE, MAX_FINE_ADJUST + 1));
  await assertFails(write(ALICE, 1000, EVENT_ID, { reason: '면제' }), '사유는 적지 않는다');
  await assertFails(write(ALICE, 1000, EVENT_ID, { updatedBy: ALICE }), '고친 사람은 적지 않는다');
  await assertFails(write(ALICE, 1000, EVENT_ID, { updatedAt: new Date('2026-01-01') }));
  await assertFails(setDoc(adjRef(db(ALICE)), { amount: 1000 }));
  // 문서 ID는 벌금 내역 ID(settle_날짜_uid)만
  await assertFails(write(ALICE, 1000, 'anything'));
  await assertFails(write(ALICE, 1000, `settle_2026-1-21_${ALICE}`));
  await assertFails(write(ALICE, 1000, 'settle_2026-11-21_'));
  // 문서 자체 삭제는 하지 않는다(지우기는 0을 쓴다)
  await assertFails(deleteDoc(adjRef(db(ALICE))));
});
