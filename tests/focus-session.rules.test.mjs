// 같이 집중 세션 Firestore 보안 규칙 테스트 (focusSessions/current, focusParticipants/{uid})
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, increment, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { focusChatDoc, focusJoinDoc, focusSessionDoc } from '../src/features/groups/focusSessionModel.mjs';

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
const chatRef = (store, id) => doc(store, 'friendGroups', GROUP_ID, 'focusChat', id);
const CHAT_IDS = ['m1', 'm2', 'm3'];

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
    for (const id of CHAT_IDS) await deleteDoc(chatRef(s, id));
    await setDoc(doc(s, 'friendGroups', GROUP_ID), { name: '집중방', ownerUid: ALICE, memberUids: [ALICE, BOB, CAROL] });
    for (const uid of [ALICE, BOB, CAROL]) {
      await setDoc(doc(s, 'friendGroups', GROUP_ID, 'members', uid), { uid, displayName: NAMES[uid], status: 'active' });
    }
  });
});
after(async () => { await env?.cleanup(); });

test('세션 열기: 그룹 멤버가 자기 이름으로만, 길이 1분 이상·시작 24시간 안·모닥불/꽃 언덕/기차 테마만', async () => {
  await assertFails(setDoc(sessionRef(db(STRANGER)), newSession(STRANGER)));
  await assertFails(setDoc(sessionRef(db(BOB)), newSession(ALICE)), '남을 방장으로');
  await assertFails(setDoc(sessionRef(db(BOB)), newSession(BOB, { hostName: '앨리스' })));
  await assertFails(setDoc(doc(db(BOB), 'friendGroups', GROUP_ID, 'focusSessions', 'other'), newSession(BOB)));
  for (const bad of [
    { durationMin: 0 }, { durationMin: 10000 }, { durationMin: 50.5 }, { startOffsetSec: 86401 }, { startOffsetSec: -1 },
    { theme: 'tower' }, { title: '' }, { title: '가'.repeat(21) }, { extra: 1 }, { prevSessionId: 'sess-0' },
    { createdAt: Timestamp.fromMillis(Date.now() - 10 * MIN) }, { petType: 'unicorn' },
  ]) {
    await assertFails(setDoc(sessionRef(db(BOB)), newSession(BOB, bad)), JSON.stringify(bad));
  }
  await assertSucceeds(setDoc(sessionRef(db(BOB)), { ...newSession(BOB, { startOffsetSec: 86400, durationMin: 600 }), theme: 'garden' }));
  // 새 동물 펫과 앱에서 없앤 plant·fire(이전 버전 앱) 모두 받는다.
  for (const petType of ['redpanda', 'plant', 'fire']) {
    await seedSession(51);
    await assertSucceeds(setDoc(sessionRef(db(BOB)), newSession(BOB, { petType, petStage: 3 })), petType);
  }
  await seedSession(51);
  await assertSucceeds(setDoc(sessionRef(db(BOB)), newSession(BOB, { theme: 'train' })));
});

test('세션 열기: 친구들에게 알리기(notify)는 true/false만, 없는 예전 모양도 받는다', async () => {
  const { notify, ...old } = newSession(BOB);
  await assertFails(setDoc(sessionRef(db(BOB)), newSession(BOB, { notify: 'no' })));
  await assertSucceeds(setDoc(sessionRef(db(BOB)), newSession(BOB, { notify: false })));
  await seedSession(51);
  await assertSucceeds(setDoc(sessionRef(db(BOB)), old), 'notify 없이 쓰는 예전 앱');
  assert.equal(notify, true);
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
  await seedSession(51); // 끝남(저절로 닫히지 않고 남아 있다)
  await assertFails(setDoc(sessionRef(db(BOB)), newSession(BOB, { sessionId: 'sess-1' })), '같은 세션 ID로는 못 덮는다');
  await assertSucceeds(setDoc(sessionRef(db(BOB)), newSession(BOB)));
});

test('바로 시작: 시작 전 세션의 참가자가 시작 시각만 지금 서버 시각으로 한 번 찍는다', async () => {
  await seedSession(1, { startOffsetSec: 40 * 60 }); // 39분 뒤 시작
  await seedPart(BOB);
  await seedPart(CAROL, { sessionId: 'sess-old' });
  const startNow = (uid, extra = {}) => updateDoc(sessionRef(db(uid)), { startedAt: serverTimestamp(), ...extra });
  await assertFails(startNow(CAROL), '참가자가 아니면 못 누른다');
  await assertFails(startNow(STRANGER));
  await assertFails(updateDoc(sessionRef(db(BOB)), { startedAt: Timestamp.fromMillis(Date.now() + 10 * MIN) }), '나중 시각으로는 못 미룬다');
  await assertFails(startNow(BOB, { durationMin: 5 }), '다른 필드는 못 바꾼다');
  await assertSucceeds(startNow(BOB));
  await assertFails(startNow(BOB), '한 번만');
  // 시작했으니 진행 중: 끝나기 전에는 새 세션으로 덮을 수 없고, 50분 뒤 끝나면 '한 번 더'를 누를 수 있다
  await assertFails(setDoc(sessionRef(db(CAROL)), newSession(CAROL)));
  await seedSession(60, { startOffsetSec: 40 * 60 });
  await assertFails(startNow(BOB), '이미 시작한 세션(시작 시각이 지난)은 못 누른다');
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
  for (const bad of [{ focusSec: 60 }, { vote: 'again' }, { againAt: serverTimestamp() }, { note: '미리' }, { joinedAt: Timestamp.fromMillis(Date.now() - 30 * MIN) }, { extra: true }]) {
    await assertFails(join(CAROL, 'sess-1', bad), JSON.stringify(bad));
  }
  await seedSession(51);
  await assertFails(join(CAROL), '끝난 세션에는 참가할 수 없다');
});

test("같은 세션 안에서는 과목 공개·집중 시간·이모지·한 줄·'한 번 더'만 본인이 고친다", async () => {
  await seedSession(52);
  await seedPart(BOB);
  const bob = partRef(db(BOB), BOB);
  const ts = serverTimestamp();
  await assertSucceeds(updateDoc(bob, { showSubject: false, updatedAt: ts }));
  await assertSucceeds(updateDoc(bob, { focusSec: 1800, countedRunStart: Date.now() - 40 * MIN, updatedAt: ts }));
  await assertSucceeds(updateDoc(bob, { emoji: '🔥', emojiAt: ts, updatedAt: ts }));
  await assertSucceeds(updateDoc(bob, { note: '통계 3장 끝!', updatedAt: ts }));
  await assertSucceeds(updateDoc(bob, { vote: 'again', againAt: ts, updatedAt: ts }));
  await assertSucceeds(updateDoc(bob, { vote: '', againAt: null, updatedAt: ts }));
  await assertFails(updateDoc(bob, { vote: 'again', againAt: Timestamp.fromMillis(Date.now() - MIN), updatedAt: ts }), '누른 시각은 서버 시각');
  await assertFails(updateDoc(bob, { vote: '', againAt: ts, updatedAt: ts }), '취소하면 누른 시각을 비운다');
  for (const bad of [
    { emoji: '🍕', emojiAt: ts }, { emoji: '👏', emojiAt: Timestamp.fromMillis(Date.now() - MIN) }, { note: '가'.repeat(41) },
    { vote: 'maybe' }, { focusSec: 599941 }, { focusSec: -1 }, { joinedAt: ts }, { uid: CAROL },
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

test("'한 번 더'는 세션이 끝난 뒤에만 누른다", async () => {
  await seedSession(20);
  await seedPart(BOB);
  const ts = serverTimestamp();
  await assertFails(updateDoc(partRef(db(BOB), BOB), { vote: 'again', againAt: ts, updatedAt: ts }));
});

test("'한 번 더'로 열기: 끝난 세션에서 '한 번 더'를 누른 참가자가 자기 이름으로, 길이·시작은 새로 정한다", async () => {
  const againOpen = (uid, extra = {}) => {
    const store = db(uid);
    const batch = writeBatch(store);
    const ts = serverTimestamp();
    batch.set(sessionRef(store), newSession(uid, { sessionId: 'sess-2', prevSessionId: 'sess-1', durationMin: 25, startOffsetSec: 600, ...extra }));
    batch.set(partRef(store, uid), focusJoinDoc({ uid, sessionId: 'sess-2', showSubject: true, ts }));
    return batch.commit();
  };
  await seedPart(BOB, { vote: 'again', againAt: Timestamp.now() });
  await seedPart(CAROL);

  await seedSession(20); // 아직 진행 중
  await assertFails(againOpen(BOB));
  await seedSession(60); // 끝난 지 10분 — 저절로 닫히지 않았다
  await assertFails(againOpen(CAROL), "'한 번 더'를 누르지 않은 사람");
  await assertFails(againOpen(STRANGER));
  await assertFails(againOpen(BOB, { prevSessionId: 'sess-0' }));
  await assertFails(againOpen(BOB, { hostUid: ALICE, hostName: NAMES[ALICE] }), '남을 방장으로');
  await assertSucceeds(againOpen(BOB));
});

test('이모지 연타: emojiCount는 한 번에 1~50씩 늘리기만 한다', async () => {
  await seedSession(52);
  await seedPart(BOB);
  const bob = partRef(db(BOB), BOB);
  const throwEmoji = (n) => updateDoc(bob, { emoji: '👏', emojiAt: serverTimestamp(), emojiCount: increment(n), updatedAt: serverTimestamp() });
  await assertSucceeds(throwEmoji(5));
  await assertSucceeds(throwEmoji(50));
  await assertFails(throwEmoji(51));
  await assertFails(updateDoc(bob, { emojiCount: 0, updatedAt: serverTimestamp() }), '줄일 수 없다');
  assert.equal((await getDoc(partRef(db(CAROL), BOB))).data().emojiCount, 55);
  await assertFails(join(CAROL, 'sess-1', { emojiCount: 3 }), '참가할 때는 0');
});

test('채팅: 끝난 지금 세션의 참가자만 한 줄씩 보내고, 고칠 수 없고, 지난 세션 것은 그룹 멤버가 치운다', async () => {
  const say = (uid, id, extra = {}) => setDoc(chatRef(db(uid), id), { ...focusChatDoc({ uid, sessionId: 'sess-1', text: '수고했어!', ts: serverTimestamp() }), ...extra });
  await seedPart(BOB);
  await seedSession(20);
  await assertFails(say(BOB, 'm1'), '진행 중에는 보낼 수 없다');
  await seedSession(52);
  await assertFails(say(CAROL, 'm1'), '참가자가 아니다');
  await assertFails(say(STRANGER, 'm1'));
  for (const bad of [{ sessionId: 'sess-0' }, { text: '' }, { text: '가'.repeat(101) }, { uid: ALICE }, { extra: 1 }, { createdAt: Timestamp.fromMillis(Date.now() - MIN) }]) {
    await assertFails(say(BOB, 'm1', bad), JSON.stringify(bad));
  }
  await assertSucceeds(say(BOB, 'm1'));
  await assertSucceeds(say(BOB, 'm2', { text: '가'.repeat(100) }));
  const log = query(collection(db(CAROL), 'friendGroups', GROUP_ID, 'focusChat'), where('sessionId', '==', 'sess-1'));
  assert.equal((await assertSucceeds(getDocs(log))).size, 2, '그룹 멤버는 읽는다');
  await assertFails(getDocs(collection(db(STRANGER), 'friendGroups', GROUP_ID, 'focusChat')));
  await assertFails(updateDoc(chatRef(db(BOB), 'm1'), { text: '고침' }), '고칠 수 없다');
  await assertFails(deleteDoc(chatRef(db(CAROL), 'm1')), '지금 세션의 남의 메시지');
  await assertSucceeds(deleteDoc(chatRef(db(BOB), 'm1')), '내 메시지');
  await seedSession(-5, { sessionId: 'sess-2' });
  await assertSucceeds(deleteDoc(chatRef(db(CAROL), 'm2')), '지난 세션 채팅은 새 세션을 연 사람이 치운다');
  await assertFails(deleteDoc(chatRef(db(STRANGER), 'm3')));
});
