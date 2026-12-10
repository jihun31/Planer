// 같이 집중 세션 Firestore 보안 규칙 테스트 (focusSessions/current, focusParticipants/{uid})
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { focusJoinDoc, focusSessionDoc, rolloverSessionDoc } from '../src/features/groups/focusSessionModel.mjs';

const ALICE = 'fs-alice-uid';
const BOB = 'fs-bob-uid';
const CAROL = 'fs-carol-uid';
const STRANGER = 'fs-stranger-uid';
const GROUP_ID = 'fg-focus-1';
const NAMES = { [ALICE]: '앨리스', [BOB]: '밥', [CAROL]: '캐럴' };
const MIN = 60 * 1000;

let env;
const db = (uid) => env.authenticatedContext(uid).firestore();
const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
const sessionRef = (store) => doc(store, 'friendGroups', GROUP_ID, 'focusSessions', 'current');
const partRef = (store, uid) => doc(store, 'friendGroups', GROUP_ID, 'focusParticipants', uid);

const newSession = (uid, extra = {}) => ({
  ...focusSessionDoc({ sessionId: 'sess-new', title: '벼락치기 클럽', hostUid: uid, hostName: NAMES[uid], durationMin: 50, startOffsetSec: 300, pet: { type: 'maomao', stage: 2 }, ts: serverTimestamp() }),
  ...extra,
});
/** createdAt이 minutesAgo분 전인 세션을 규칙 없이 넣는다 */
const seedSession = (minutesAgo, extra = {}) => seed((s) => setDoc(sessionRef(s), {
  ...focusSessionDoc({ sessionId: 'sess-1', title: '벼락치기 클럽', hostUid: ALICE, hostName: NAMES[ALICE], durationMin: 50, startOffsetSec: 0, ts: null }),
  createdAt: Timestamp.fromMillis(Date.now() - minutesAgo * MIN),
  ...extra,
}));
const seedPart = (uid, extra = {}) => seed((s) => setDoc(partRef(s, uid), {
  ...focusJoinDoc({ uid, sessionId: 'sess-1', ts: Timestamp.now() }), ...extra,
}));
const join = (uid, sessionId = 'sess-1', extra = {}) => setDoc(partRef(db(uid), uid), {
  ...focusJoinDoc({ uid, sessionId, showSubject: true, ts: serverTimestamp() }), ...extra,
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-planer-security',
    firestore: { host: '127.0.0.1', port: 8088, rules: fs.readFileSync('firestore.rules', 'utf8') },
  });
});
// 규칙 테스트 파일들이 같은 에뮬레이터를 함께 쓰므로 clearFirestore 대신 이 그룹 문서만 지우고 다시 넣는다.
beforeEach(async () => {
  await seed(async (s) => {
    await deleteDoc(sessionRef(s));
    for (const uid of [ALICE, BOB, CAROL, STRANGER]) await deleteDoc(partRef(s, uid));
    await setDoc(doc(s, 'friendGroups', GROUP_ID), { name: '집중방', ownerUid: ALICE, memberUids: [ALICE, BOB, CAROL] });
    for (const uid of [ALICE, BOB, CAROL]) {
      await setDoc(doc(s, 'friendGroups', GROUP_ID, 'members', uid), { uid, displayName: NAMES[uid], status: 'active' });
    }
  });
});
after(async () => { await env?.cleanup(); });

test('세션 열기: 그룹 멤버가 자기 이름으로만, 길이 5~180분·시작 24시간 안·모닥불 테마만', async () => {
  await assertFails(setDoc(sessionRef(db(STRANGER)), newSession(STRANGER)));
  await assertFails(setDoc(sessionRef(db(BOB)), newSession(ALICE)), '남을 방장으로');
  await assertFails(setDoc(sessionRef(db(BOB)), newSession(BOB, { hostName: '앨리스' })));
  await assertFails(setDoc(doc(db(BOB), 'friendGroups', GROUP_ID, 'focusSessions', 'other'), newSession(BOB)));
  for (const bad of [
    { durationMin: 4 }, { durationMin: 181 }, { durationMin: 50.5 }, { startOffsetSec: 86401 }, { startOffsetSec: -1 },
    { theme: 'tower' }, { title: '' }, { title: '가'.repeat(21) }, { extra: 1 }, { prevSessionId: 'sess-0' },
    { createdAt: Timestamp.fromMillis(Date.now() - 10 * MIN) }, { petType: 'unicorn' },
  ]) {
    await assertFails(setDoc(sessionRef(db(BOB)), newSession(BOB, bad)), JSON.stringify(bad));
  }
  await assertSucceeds(setDoc(sessionRef(db(BOB)), newSession(BOB, { startOffsetSec: 86400, durationMin: 180 })));
});

test('세션 열기는 세션 문서와 방장 참가자 문서를 한 번에 쓴다(앱과 같은 batch)', async () => {
  const openBatch = (uid, sessionId) => {
    const store = db(uid);
    const batch = writeBatch(store);
    const ts = serverTimestamp();
    batch.set(sessionRef(store), newSession(uid, { sessionId }));
    batch.set(partRef(store, uid), focusJoinDoc({ uid, sessionId, showSubject: true, ts }));
    return batch.commit();
  };
  await assertSucceeds(openBatch(BOB, 'sess-new'));
  await seedSession(51);
  await seedPart(BOB);
  await assertSucceeds(openBatch(BOB, 'sess-next'), '지난 세션 참가 문서를 새 세션으로 덮어쓴다');
});

test('그룹당 진행 중인 세션은 하나: 끝나기 전에는 덮어쓸 수 없고, 끝난 뒤에는 새로 열 수 있다', async () => {
  await seedSession(20); // 50분 중 20분 지남
  await assertFails(setDoc(sessionRef(db(BOB)), newSession(BOB)));
  await assertFails(setDoc(sessionRef(db(ALICE)), newSession(ALICE)));
  await seedSession(51); // 끝났고 쉬는 시간 중
  await assertFails(setDoc(sessionRef(db(BOB)), newSession(BOB, { sessionId: 'sess-1' })), '같은 세션 ID로는 못 덮는다');
  await assertSucceeds(setDoc(sessionRef(db(BOB)), newSession(BOB)));
});

test('세션 취소는 방장만, 읽기는 그룹 멤버만', async () => {
  await seedSession(-5);
  await assertSucceeds(getDoc(sessionRef(db(CAROL))));
  await assertFails(getDoc(sessionRef(db(STRANGER))));
  await seedPart(BOB);
  await assertSucceeds(getDocs(collection(db(CAROL), 'friendGroups', GROUP_ID, 'focusParticipants')));
  await assertFails(getDocs(collection(db(STRANGER), 'friendGroups', GROUP_ID, 'focusParticipants')));
  await assertFails(deleteDoc(sessionRef(db(BOB))));
  await assertSucceeds(deleteDoc(sessionRef(db(ALICE))));
});

test('마지막 참가자는 나가면서 세션을 닫을 수 있다(내 참가 문서와 같은 쓰기에서만)', async () => {
  await seedSession(20, { hostUid: ALICE });
  await seedPart(BOB);
  const leaveAndClose = (uid) => {
    const store = db(uid);
    const batch = writeBatch(store);
    batch.delete(partRef(store, uid));
    batch.delete(sessionRef(store));
    return batch.commit();
  };
  await assertFails(deleteDoc(sessionRef(db(BOB))), '참가 문서를 지우지 않고 세션만 닫을 수 없다');
  await assertFails(leaveAndClose(CAROL), '참가자가 아니면 닫을 수 없다');
  await seedPart(CAROL, { sessionId: 'sess-old' });
  await assertFails(leaveAndClose(CAROL), '지난 세션 참가자는 닫을 수 없다');
  await assertSucceeds(leaveAndClose(BOB));
  assert.equal((await getDoc(sessionRef(db(CAROL)))).exists(), false);
});

test('참가: 지금 세션에 본인 문서만, 끝나기 전까지(늦은 합류 허용), 빈 상태로 시작', async () => {
  await seedSession(40); // 진행 중, 남은 10분
  await assertSucceeds(join(BOB));
  await assertFails(join(STRANGER));
  await assertFails(setDoc(partRef(db(BOB), CAROL), focusJoinDoc({ uid: CAROL, sessionId: 'sess-1', ts: serverTimestamp() })));
  await assertFails(join(CAROL, 'sess-other'));
  for (const bad of [{ focusSec: 60 }, { vote: 'again' }, { note: '미리' }, { joinedAt: Timestamp.fromMillis(Date.now() - 30 * MIN) }, { extra: true }]) {
    await assertFails(join(CAROL, 'sess-1', bad), JSON.stringify(bad));
  }
  await seedSession(51);
  await assertFails(join(CAROL), '끝난 세션에는 참가할 수 없다');
});

test('같은 세션 안에서는 과목 공개·집중 시간·이모지·한 줄·투표만 본인이 고친다', async () => {
  await seedSession(52);
  await seedPart(BOB);
  const bob = partRef(db(BOB), BOB);
  const ts = serverTimestamp();
  await assertSucceeds(updateDoc(bob, { showSubject: false, updatedAt: ts }));
  await assertSucceeds(updateDoc(bob, { focusSec: 1800, countedRunStart: Date.now() - 40 * MIN, updatedAt: ts }));
  await assertSucceeds(updateDoc(bob, { emoji: '🔥', emojiAt: ts, updatedAt: ts }));
  await assertSucceeds(updateDoc(bob, { note: '통계 3장 끝!', updatedAt: ts }));
  await assertSucceeds(updateDoc(bob, { vote: 'again', updatedAt: ts }));
  for (const bad of [
    { emoji: '🍕', emojiAt: ts }, { emoji: '👏', emojiAt: Timestamp.fromMillis(Date.now() - MIN) }, { note: '가'.repeat(41) },
    { vote: 'maybe' }, { focusSec: 10801 }, { focusSec: -1 }, { joinedAt: ts }, { uid: CAROL },
  ]) {
    await assertFails(updateDoc(bob, { ...bad, updatedAt: ts }), JSON.stringify(bad));
  }
  await assertFails(updateDoc(bob, { vote: 'stop', updatedAt: Timestamp.fromMillis(Date.now() - MIN) }));
  await assertFails(updateDoc(partRef(db(CAROL), BOB), { vote: 'stop', updatedAt: ts }), '남의 문서');
  await assertFails(deleteDoc(partRef(db(CAROL), BOB)));
  await assertSucceeds(deleteDoc(bob));
});

test('지난 세션 문서는 새 세션에 참가할 때 덮어쓴다', async () => {
  await seedSession(-5, { sessionId: 'sess-2' });
  await seedPart(BOB, { vote: 'again', focusSec: 900 });
  await assertFails(updateDoc(partRef(db(BOB), BOB), { sessionId: 'sess-2', updatedAt: serverTimestamp() }), '집중 시간을 그대로 들고 갈 수 없다');
  await assertSucceeds(join(BOB, 'sess-2'));
});

test("'한 번 더' 이어 열기: 쉬는 시간이 끝난 뒤, 찬성한 참가자가 같은 이름·길이·방장으로만", async () => {
  const prev = () => ({
    ...focusSessionDoc({ sessionId: 'sess-1', title: '벼락치기 클럽', hostUid: ALICE, hostName: NAMES[ALICE], durationMin: 50, startOffsetSec: 0, ts: null }),
  });
  const rollover = (uid, extra = {}) => setDoc(sessionRef(db(uid)), { ...rolloverSessionDoc(prev(), 'sess-2', serverTimestamp()), ...extra });
  await seedPart(BOB, { vote: 'again' });
  await seedPart(CAROL, { vote: 'stop' });

  await seedSession(53); // 끝나고 3분: 아직 쉬는 시간
  await assertFails(rollover(BOB));
  await seedSession(56); // 쉬는 시간 끝
  await assertFails(rollover(CAROL), '반대한 사람');
  await assertFails(rollover(STRANGER));
  await assertFails(rollover(BOB, { title: '다른 이름' }));
  await assertFails(rollover(BOB, { durationMin: 25 }));
  await assertFails(rollover(BOB, { startOffsetSec: 600 }));
  await assertFails(rollover(BOB, { prevSessionId: 'sess-0' }));
  await assertSucceeds(rollover(BOB));
});
