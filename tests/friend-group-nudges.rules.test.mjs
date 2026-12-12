// 친구 그룹 깨우기(nudges) Firestore 보안 규칙 테스트 (docs/friend-groups-design.md 2.9)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { nudgeDoc, nudgeId } from '../src/features/groups/nudgeModel.mjs';

const ALICE = 'nd-alice-uid';
const BOB = 'nd-bob-uid';
const CAROL = 'nd-carol-uid';
const STRANGER = 'nd-stranger-uid';
const GROUP_ID = 'fg-nudge-1';

function kstDay(offset = 0) {
  return new Date(Date.now() + (9 - 5) * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);
}
const TODAY = kstDay(0);
const YESTERDAY = kstDay(-1);

let env;
const db = (uid) => env.authenticatedContext(uid).firestore();
const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
const NAMES = { [ALICE]: '앨리스', [BOB]: '밥', [CAROL]: '캐럴' };

const nudgeRef = (store, from, to) => doc(store, 'friendGroups', GROUP_ID, 'nudges', nudgeId(from, to));
const send = (from, to, extra = {}) => setDoc(nudgeRef(db(from), from, to), nudgeDoc({
  fromUid: from, toUid: to, fromName: NAMES[from], message: '', pet: { type: 'cat', stage: 3 }, sentDate: TODAY,
  ts: serverTimestamp(), ...extra,
}));
const seedNudge = (from, to, minutesAgo, extra = {}) => seed((s) => setDoc(nudgeRef(s, from, to), {
  ...nudgeDoc({ fromUid: from, toUid: to, fromName: NAMES[from], sentDate: TODAY, ts: null }),
  sentAt: Timestamp.fromMillis(Date.now() - minutesAgo * 60e3),
  ...extra,
}));

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-planer-security',
    firestore: { host: '127.0.0.1', port: 8088, rules: fs.readFileSync('firestore.rules', 'utf8') },
  });
  await seed(async (s) => {
    await setDoc(doc(s, 'friendGroups', GROUP_ID), { name: '깨우기방', ownerUid: ALICE, memberUids: [ALICE, BOB, CAROL] });
    for (const uid of [ALICE, BOB, CAROL]) {
      await setDoc(doc(s, 'friendGroups', GROUP_ID, 'members', uid), { uid, displayName: NAMES[uid], status: 'active' });
    }
  });
});
after(async () => { await env?.cleanup(); });

test('깨우기 보내기: 그룹 멤버만, 자기 자신·남 사칭·잘못된 모양 금지', async () => {
  await assertSucceeds(send(ALICE, BOB));
  await assertSucceeds(send(ALICE, CAROL, { message: '일어나 공부하자!', pet: null }));
  await assertSucceeds(send(BOB, ALICE, { message: '가'.repeat(30) }));

  // 자기 자신, 그룹 밖 사람에게, 그룹 밖 사람이 보내기
  await assertFails(setDoc(nudgeRef(db(CAROL), CAROL, CAROL), nudgeDoc({
    fromUid: CAROL, toUid: CAROL, fromName: NAMES[CAROL], sentDate: TODAY, ts: serverTimestamp(),
  })));
  await assertFails(setDoc(nudgeRef(db(CAROL), CAROL, STRANGER), nudgeDoc({
    fromUid: CAROL, toUid: STRANGER, fromName: NAMES[CAROL], sentDate: TODAY, ts: serverTimestamp(),
  })));
  await assertFails(setDoc(nudgeRef(db(STRANGER), STRANGER, BOB), nudgeDoc({
    fromUid: STRANGER, toUid: BOB, fromName: '낯선 사람', sentDate: TODAY, ts: serverTimestamp(),
  })));

  // 남 사칭: 보낸 사람 uid·문서 ID·이름이 맞아야 한다
  const base = { toUid: BOB, sentDate: TODAY, ts: serverTimestamp() };
  await assertFails(setDoc(nudgeRef(db(CAROL), ALICE, BOB), nudgeDoc({ ...base, fromUid: ALICE, fromName: NAMES[ALICE] })));
  await assertFails(setDoc(nudgeRef(db(CAROL), CAROL, ALICE), nudgeDoc({ ...base, fromUid: CAROL, fromName: NAMES[CAROL] })));
  await assertFails(setDoc(nudgeRef(db(CAROL), CAROL, BOB), nudgeDoc({ ...base, fromUid: CAROL, fromName: '앨리스' })));

  // 모양: 31자 한마디, 지난 날짜, 시계 조작, 이미 본 것처럼, 모르는 펫, 남는 필드
  const carolToBob = (patch) => setDoc(nudgeRef(db(CAROL), CAROL, BOB), {
    ...nudgeDoc({ ...base, fromUid: CAROL, fromName: NAMES[CAROL] }), ...patch,
  });
  await assertFails(carolToBob({ message: '가'.repeat(31) }));
  await assertFails(carolToBob({ sentDate: YESTERDAY }));
  await assertFails(carolToBob({ sentAt: Timestamp.fromMillis(Date.now() - 60e3) }));
  await assertFails(carolToBob({ seenAt: serverTimestamp() }));
  await assertFails(carolToBob({ petType: 'unicorn', petStage: 1 }));
  await assertFails(carolToBob({ petType: 'cat', petStage: 6 }));
  await assertFails(carolToBob({ extra: true }));
  await assertSucceeds(carolToBob({ petType: 'maomao', petStage: 3 }));
  await assertSucceeds(carolToBob({ petType: 'bookfox', petStage: 5 }));
  // 앱에서 없앤 plant·fire도 이전 버전 앱이 보낼 수 있다.
  await assertSucceeds(carolToBob({ petType: 'plant', petStage: 2 }));
  await assertSucceeds(carolToBob({ petType: 'fire', petStage: 4 }));
});

test('5분 대기는 앱에서만 막는다: 규칙은 같은 친구에게 바로 다시 보내도 허용한다(숨은 개발자 모드)', async () => {
  await seedNudge(BOB, CAROL, 0.1);
  await assertSucceeds(send(BOB, CAROL));
  await seed((s) => deleteDoc(nudgeRef(s, BOB, ALICE)));
  await assertSucceeds(send(BOB, ALICE)); // 다른 친구에게도 바로 보낼 수 있다

  await seedNudge(BOB, CAROL, 0.1, { seenAt: Timestamp.now() });
  await assertSucceeds(send(BOB, CAROL, { message: '또 깨움' })); // 새로 덮어쓰고 seenAt 다시 null
  const snap = await getDoc(nudgeRef(db(BOB), BOB, CAROL));
  assert.equal(snap.data().seenAt, null);
  assert.equal(snap.data().message, '또 깨움');
});

test('읽기는 보낸 사람·받는 사람만, 받음 표시는 받는 사람만 한 번', async () => {
  await seedNudge(ALICE, BOB, 1);
  const aliceToBob = (uid) => nudgeRef(db(uid), ALICE, BOB);

  await assertSucceeds(getDoc(aliceToBob(ALICE)));
  await assertSucceeds(getDoc(aliceToBob(BOB)));
  await assertFails(getDoc(aliceToBob(CAROL)));
  await assertFails(getDoc(aliceToBob(STRANGER)));

  // 받는 쪽 구독(toUid == 나)·보낸 쪽 구독(fromUid == 나)은 되고, 조건 없는 목록은 안 된다
  const nudges = (uid) => collection(db(uid), 'friendGroups', GROUP_ID, 'nudges');
  await assertSucceeds(getDocs(query(nudges(BOB), where('toUid', '==', BOB))));
  await assertSucceeds(getDocs(query(nudges(ALICE), where('fromUid', '==', ALICE))));
  await assertFails(getDocs(nudges(CAROL)));
  await assertFails(getDocs(query(nudges(CAROL), where('toUid', '==', BOB))));

  // 받음 표시: 보낸 사람·제3자 불가, 다른 필드 함께 바꾸기 불가, 서버 시각만
  await assertFails(updateDoc(aliceToBob(ALICE), { seenAt: serverTimestamp() }));
  await assertFails(updateDoc(aliceToBob(CAROL), { seenAt: serverTimestamp() }));
  await assertFails(updateDoc(aliceToBob(BOB), { seenAt: serverTimestamp(), message: '바꿈' }));
  await assertFails(updateDoc(aliceToBob(BOB), { seenAt: Timestamp.fromMillis(Date.now() - 3600e3) }));
  await assertSucceeds(updateDoc(aliceToBob(BOB), { seenAt: serverTimestamp() }));
  await assertFails(updateDoc(aliceToBob(BOB), { seenAt: serverTimestamp() })); // 이미 표시함

  // 지우기는 누구도 못 한다
  await assertFails(deleteDoc(aliceToBob(ALICE)));
  await assertFails(deleteDoc(aliceToBob(BOB)));
});

test('그룹을 나간 친구에게는 보낼 수 없다', async () => {
  await seed((s) => setDoc(doc(s, 'friendGroups', GROUP_ID), { name: '깨우기방', ownerUid: ALICE, memberUids: [ALICE, BOB] }));
  await seed((s) => deleteDoc(nudgeRef(s, ALICE, CAROL)));
  await assertFails(send(ALICE, CAROL));
  await assertFails(send(CAROL, ALICE));
  await seed((s) => setDoc(doc(s, 'friendGroups', GROUP_ID), { name: '깨우기방', ownerUid: ALICE, memberUids: [ALICE, BOB, CAROL] }));
});
