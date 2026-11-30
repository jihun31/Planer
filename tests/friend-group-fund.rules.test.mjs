// 친구 그룹 모임 통장(fund·fundFees·fundExpenses) Firestore 보안 규칙 테스트
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  fundCreateDoc,
  fundExpenseDoc,
  fundExpenseUpdate,
  fundFeeDoc,
  fundUpdate,
} from '../src/features/groups/groupFund.mjs';

const ALICE = 'fd-alice-uid';
const BOB = 'fd-bob-uid';
const LEFT = 'fd-left-uid';
const STRANGER = 'fd-stranger-uid';
const GROUP_ID = 'fg-fund-1';

function kstDay(offset = 0) {
  return new Date(Date.now() + (9 - 5) * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);
}
const TODAY = kstDay(0);
const LAST_MONTH_DAY = kstDay(-40);

let env;
const db = (uid) => env.authenticatedContext(uid).firestore();
const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
const fundRef = (store, id = 'main') => doc(store, 'friendGroups', GROUP_ID, 'fund', id);
const feeRef = (store, month) => doc(store, 'friendGroups', GROUP_ID, 'fundFees', month);
const expensesCol = (store) => collection(store, 'friendGroups', GROUP_ID, 'fundExpenses');

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-planer-security',
    firestore: { host: '127.0.0.1', port: 8088, rules: fs.readFileSync('firestore.rules', 'utf8') },
  });
  await seed(async (s) => {
    await setDoc(doc(s, 'friendGroups', GROUP_ID), { name: '공양미', ownerUid: ALICE, memberUids: [ALICE, BOB] });
    for (const uid of [ALICE, BOB]) {
      await setDoc(doc(s, 'friendGroups', GROUP_ID, 'members', uid), { uid, displayName: uid, status: 'active' });
    }
    await setDoc(doc(s, 'friendGroups', GROUP_ID, 'members', LEFT), { uid: LEFT, displayName: LEFT, status: 'left' });
  });
});
after(async () => { await env?.cleanup(); });

test('통장 설정: 멤버 누구나 만들고 고치며, 쓴 사람은 본인만 적는다', async () => {
  const create = (uid, patch = {}) => setDoc(fundRef(db(uid)), {
    ...fundCreateDoc({ startAmount: 100000, startDate: '2026-09-01', createdDate: TODAY, uid, ts: serverTimestamp() }), ...patch,
  });
  await assertFails(create(STRANGER));
  await assertFails(create(LEFT));
  await assertFails(setDoc(fundRef(db(ALICE), 'second'), fundCreateDoc({
    startAmount: 0, startDate: TODAY, createdDate: TODAY, uid: ALICE, ts: serverTimestamp(),
  })), '한 그룹에 통장 하나');
  await assertFails(create(ALICE, { updatedBy: BOB }));
  await assertFails(create(ALICE, { startAmount: -1 }));
  await assertFails(create(ALICE, { startAmount: 1.5 }));
  await assertFails(create(ALICE, { startAmount: 100000001 }));
  await assertFails(create(ALICE, { startDate: '2026/09/01' }));
  await assertFails(create(ALICE, { createdDate: LAST_MONTH_DAY }));
  await assertFails(create(ALICE, { extra: 1 }));

  // 처음 시작: 통장 + 이번 달 회비를 한 번에
  const alice = db(ALICE);
  const batch = writeBatch(alice);
  batch.set(fundRef(alice), fundCreateDoc({ startAmount: 100000, startDate: '2026-09-01', createdDate: TODAY, uid: ALICE, ts: serverTimestamp() }));
  const fee = fundFeeDoc({ amount: 50000, today: TODAY, uid: ALICE, ts: serverTimestamp() });
  batch.set(feeRef(alice, fee.id), fee.data);
  await assertSucceeds(batch.commit());

  // 다른 멤버(밥)가 고친다. 만든 날(createdDate)은 못 바꾼다.
  await assertSucceeds(updateDoc(fundRef(db(BOB)), fundUpdate({ startAmount: 120000, startDate: '2026-08-01', uid: BOB, ts: serverTimestamp() })));
  await assertFails(updateDoc(fundRef(db(BOB)), { createdDate: LAST_MONTH_DAY, updatedBy: BOB, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(fundRef(db(BOB)), fundUpdate({ startAmount: 1, startDate: TODAY, uid: ALICE, ts: serverTimestamp() })));
  await assertFails(updateDoc(fundRef(db(STRANGER)), fundUpdate({ startAmount: 1, startDate: TODAY, uid: STRANGER, ts: serverTimestamp() })));
  await assertFails(deleteDoc(fundRef(db(ALICE))));

  await assertSucceeds(getDoc(fundRef(db(BOB))));
  await assertFails(getDoc(fundRef(db(STRANGER))));
  await assertFails(getDoc(fundRef(db(LEFT))));
});

test('회비 이력: 이번 달 문서만 쓸 수 있어 지난달 금액은 바꿀 수 없다', async () => {
  const write = (uid, patch = {}, month) => {
    const { id, data } = fundFeeDoc({ amount: 60000, today: TODAY, uid, ts: serverTimestamp() });
    return setDoc(feeRef(db(uid), month || id), { ...data, ...patch });
  };
  await assertSucceeds(write(BOB));
  const past = fundFeeDoc({ amount: 1000, today: LAST_MONTH_DAY, uid: BOB, ts: serverTimestamp() });
  await assertFails(setDoc(feeRef(db(BOB), past.id), past.data), '지난 날짜로 지난달 회비 쓰기');
  await assertFails(write(BOB, { month: past.id }, past.id), '오늘 날짜로 지난달 문서 쓰기');
  await assertFails(write(BOB, { amount: -1 }));
  await assertFails(write(BOB, { amount: 10000001 }));
  await assertFails(write(BOB, { updatedBy: ALICE }));
  await assertFails(write(STRANGER));
  await assertFails(deleteDoc(feeRef(db(BOB), TODAY.slice(0, 7))));
  await assertSucceeds(getDocs(collection(db(ALICE), 'friendGroups', GROUP_ID, 'fundFees')));
  await assertFails(getDocs(collection(db(STRANGER), 'friendGroups', GROUP_ID, 'fundFees')));
});

test('지출: 멤버 누구나 적고 고치고 지우며, 적은 사람은 바꿀 수 없다', async () => {
  const input = { date: TODAY, amount: 38000, memo: '카페' };
  const make = (uid, patch = {}) => addDoc(expensesCol(db(uid)), { ...fundExpenseDoc({ ...input, uid, ts: serverTimestamp() }), ...patch });
  await assertFails(make(STRANGER));
  await assertFails(make(LEFT));
  await assertFails(make(ALICE, { createdBy: BOB }));
  await assertFails(make(ALICE, { amount: 0 }));
  await assertFails(make(ALICE, { amount: 100000001 }));
  await assertFails(make(ALICE, { amount: '38000' }));
  await assertFails(make(ALICE, { memo: '가'.repeat(61) }));
  await assertFails(make(ALICE, { date: 'yesterday' }));
  await assertFails(make(ALICE, { split: true }));
  await assertFails(make(ALICE, { type: 'refund' }));
  await assertSucceeds(make(ALICE, { type: 'income', memo: '이자' }));
  const { type: _omit, ...oldShape } = fundExpenseDoc({ ...input, uid: ALICE, ts: serverTimestamp() });
  await assertSucceeds(addDoc(expensesCol(db(ALICE)), oldShape), '예전 앱(type 없음)도 적을 수 있다');

  const ref = await assertSucceeds(make(ALICE));
  const bobRef = doc(db(BOB), ref.path);
  await assertSucceeds(updateDoc(bobRef, fundExpenseUpdate({ date: TODAY, amount: 40000, memo: '카페 (고침)', uid: BOB, ts: serverTimestamp() })));
  await assertFails(updateDoc(bobRef, { createdBy: BOB, updatedBy: BOB, updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(bobRef, fundExpenseUpdate({ ...input, type: 'income', uid: BOB, ts: serverTimestamp() })));
  await assertFails(updateDoc(bobRef, fundExpenseUpdate({ ...input, type: 'gift', uid: BOB, ts: serverTimestamp() })));
  await assertFails(updateDoc(bobRef, fundExpenseUpdate({ ...input, uid: ALICE, ts: serverTimestamp() })), '남의 이름으로 고치기');
  await assertFails(updateDoc(bobRef, fundExpenseUpdate({ ...input, amount: 0, uid: BOB, ts: serverTimestamp() })));
  await assertFails(updateDoc(doc(db(STRANGER), ref.path), fundExpenseUpdate({ ...input, uid: STRANGER, ts: serverTimestamp() })));
  await assertFails(deleteDoc(doc(db(STRANGER), ref.path)));
  await assertSucceeds(getDocs(expensesCol(db(BOB))));
  await assertFails(getDocs(expensesCol(db(STRANGER))));
  await assertSucceeds(deleteDoc(bobRef));
});
