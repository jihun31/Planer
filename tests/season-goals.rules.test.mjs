// 시즌 목표 보드(seasonBoards: 옛 skillTrees·새 skillBook) · 협동 레이드(friendGroups/.../raid) · tasks 마일스톤 연동 · 사슴/라쿤 펫 규칙 테스트
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';

const ALICE = 'season-alice-uid';
const BOB = 'season-bob-uid';
const OUTSIDER = 'season-outsider-uid';
const GROUP_ID = 'season-raid-group';
const TODAY = new Date().toISOString().slice(0, 10);
// 앱의 '오늘'(한국 시간 05:00에 바뀜). 규칙의 todayDay와 같은 기준이다.
const KST_TODAY = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);

const validBoard = (extra = {}) => ({
  season: { number: 1, title: '2026 겨울방학 시즌 1', startDate: '2026-12-21', endDate: '2027-02-28' },
  stats: [{ id: 'invest', emoji: '📈', name: '투자', color: '#6366f1', xp: 120, seasonXp: 40, archived: false }],
  skillTrees: { invest: [] },
  activeQuests: [],
  completedQuests: [],
  vault: [],
  sharedQuestIds: [],
  updatedAt: serverTimestamp(),
  ...extra,
});

const validRaid = (extra = {}) => ({
  active: true,
  bossEmoji: '🐉',
  bossName: '겨울방학 미루기 드래곤',
  targetHours: 120,
  daysTotal: 14,
  startDate: TODAY,
  rewardText: '치킨 회식',
  penaltyText: '커피 쏘기',
  contributions: { [ALICE]: 10.5 },
  logs: ['Alice님이 1 HP 데미지!'],
  updatedBy: ALICE,
  updatedAt: serverTimestamp(),
  ...extra,
});

let env;
const db = uid => env.authenticatedContext(uid).firestore();
const guest = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-planer-security',
    firestore: { host: '127.0.0.1', port: 8088, rules: fs.readFileSync('firestore.rules', 'utf8') },
  });
  await env.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin, 'friendGroups', GROUP_ID), {
      name: '겨울방학 파티',
      inviteCode: 'WNTR2026',
      createdBy: ALICE,
      memberUids: [ALICE, BOB],
      createdAt: Timestamp.now(),
    });
  });
});

after(async () => { await env?.cleanup(); });

test('본인만 seasonBoards를 생성·읽기·수정·삭제할 수 있다', async () => {
  const ref = doc(db(ALICE), 'seasonBoards', ALICE);
  await assertSucceeds(setDoc(ref, validBoard()));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(setDoc(ref, validBoard({ season: null })));
  // 오프라인 저장은 바뀐 필드만 보낸다(seasonService의 saveOnDevice)
  await assertSucceeds(updateDoc(ref, { vault: [{ id: 'v1', title: '기타' }], updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { vault: [{ id: 'v2', title: '기타' }] }));
  await assertFails(getDoc(doc(db(BOB), 'seasonBoards', ALICE)));
  await assertFails(setDoc(doc(db(BOB), 'seasonBoards', ALICE), validBoard()));
  await assertFails(getDoc(doc(guest(), 'seasonBoards', ALICE)));
  await assertFails(setDoc(ref, validBoard({ extra: 1 })));
  await assertFails(setDoc(ref, validBoard({ updatedAt: Timestamp.fromMillis(0) })));
  await assertSucceeds(deleteDoc(ref));
});

test('seasonBoards는 옛 모양(skillTrees)과 새 모양(skillBook·seasonPromotions)을 모두 받는다', async () => {
  const ref = doc(db(ALICE), 'seasonBoards', ALICE);
  const { skillTrees, ...withoutTrees } = validBoard();
  const skillBook = { invest: [{ id: 'sk-1', icon: '🔎', name: '기업 분석', rankIdx: 1, hours: 0, rankHours: 0, carryPts: 0, items: [] }] };
  const promotion = { statId: 'invest', skillName: '기업 분석', fromRank: 1, toRank: 2, date: '2026-12-16' };
  await assertSucceeds(setDoc(ref, validBoard()));
  await assertSucceeds(setDoc(ref, { ...withoutTrees, skillBook, seasonPromotions: [promotion] }));
  await assertSucceeds(setDoc(ref, { ...withoutTrees, skillTrees, skillBook, seasonPromotions: [] }));
  await assertSucceeds(setDoc(ref, withoutTrees));
  await assertFails(setDoc(ref, { ...withoutTrees, skillBook: [] }));
  await assertFails(setDoc(ref, { ...withoutTrees, skillTrees: [] }));
  await assertFails(setDoc(ref, { ...withoutTrees, seasonPromotions: { a: promotion } }));
  await assertSucceeds(setDoc(ref, { ...withoutTrees, skillBook, seasonPromotions: Array.from({ length: 100 }, () => promotion) }));
  await assertFails(setDoc(ref, { ...withoutTrees, skillBook, seasonPromotions: Array.from({ length: 101 }, () => promotion) }));
  const withoutStats = { ...withoutTrees };
  delete withoutStats.stats;
  await assertFails(setDoc(ref, { ...withoutStats, skillBook }));
  await assertSucceeds(deleteDoc(ref));
});

test('마무리한 시즌 기록(history)은 본인만, 시즌 번호 문서에 정해진 모양으로 저장·읽기한다', async () => {
  const at = (uid, id = '1') => doc(db(uid), 'seasonBoards', ALICE, 'history', id);
  const record = (extra = {}) => ({
    number: 1, title: '기말고사', startDate: '2026-12-14', endDate: '2026-12-18', closedOn: '2026-12-19',
    stats: [], quests: [], promotions: [], savedAt: serverTimestamp(), ...extra,
  });
  await assertSucceeds(setDoc(at(ALICE), record()));
  await assertSucceeds(setDoc(at(ALICE), record({ title: '다시 저장' })));
  await assertSucceeds(setDoc(at(ALICE), record({ compass: { toward: '만드는 사람', avoid: '', keep: '7시간 수면' } })));
  await assertFails(setDoc(at(ALICE), record({ compass: '만드는 사람' })));
  await assertFails(setDoc(at(ALICE), record({ compass: { other: 'x' } })));
  await assertSucceeds(getDocs(collection(db(ALICE), 'seasonBoards', ALICE, 'history')));
  await assertFails(getDoc(at(BOB)));
  await assertFails(setDoc(at(BOB), record()));
  await assertFails(setDoc(at(ALICE, '2'), record()));
  await assertFails(setDoc(at(ALICE), record({ extra: 1 })));
  await assertFails(setDoc(at(ALICE), record({ quests: Array.from({ length: 161 }, () => ({})) })));
  await assertFails(setDoc(at(ALICE), record({ savedAt: Timestamp.fromMillis(0) })));
});

test('그룹 멤버만 협동 레이드(raid/main)를 읽고 수정할 수 있다', async () => {
  const refA = doc(db(ALICE), 'friendGroups', GROUP_ID, 'raid', 'main');
  const refB = doc(db(BOB), 'friendGroups', GROUP_ID, 'raid', 'main');
  const refOut = doc(db(OUTSIDER), 'friendGroups', GROUP_ID, 'raid', 'main');
  await assertSucceeds(setDoc(refA, validRaid()));
  await assertSucceeds(getDoc(refB));
  await assertSucceeds(setDoc(refB, validRaid({ updatedBy: BOB, targetHours: 140.5 })));
  await assertFails(setDoc(refB, validRaid({ updatedBy: ALICE })));
  await assertFails(setDoc(doc(db(ALICE), 'friendGroups', GROUP_ID, 'raid', 'other'), validRaid()));
  await assertFails(getDoc(refOut));
  await assertFails(setDoc(refOut, validRaid({ updatedBy: OUTSIDER })));
  await assertSucceeds(deleteDoc(refA));
});

test('협동 레이드 기여도는 각자 자기 키만 고칠 수 있고, 비우는 것은 오늘 새로 시작할 때만 된다', async () => {
  const refA = doc(db(ALICE), 'friendGroups', GROUP_ID, 'raid', 'main');
  const refB = doc(db(BOB), 'friendGroups', GROUP_ID, 'raid', 'main');
  await assertFails(setDoc(refA, validRaid({ contributions: { [ALICE]: 1, [BOB]: 5 } })));
  await assertSucceeds(setDoc(refA, validRaid({ startDate: '2026-12-01' })));
  // 옛 앱·새 앱의 기여도 동기화: 필드 경로로 내 키만 갱신
  await assertSucceeds(updateDoc(refB, {
    [`contributions.${BOB}`]: 3.2,
    logs: ['Bob님이 집중으로 3.2 HP 데미지!', 'Alice님이 1 HP 데미지!'],
    updatedBy: BOB,
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(refB, { [`contributions.${ALICE}`]: 0, updatedBy: BOB, updatedAt: serverTimestamp() }));
  await assertFails(setDoc(refB, validRaid({ startDate: '2026-12-01', contributions: { [ALICE]: 1, [BOB]: 3.2 }, updatedBy: BOB })));
  // 설정만 저장(새 앱)·화면 값 그대로 전체 저장(옛 앱)·종료
  await assertSucceeds(updateDoc(refB, { bossName: '새 보스', targetHours: 60, updatedBy: BOB, updatedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(refB, validRaid({ startDate: '2026-12-01', bossName: '새 보스', contributions: { [ALICE]: 10.5, [BOB]: 3.2 }, updatedBy: BOB })));
  await assertSucceeds(updateDoc(refB, { active: false, updatedBy: BOB, updatedAt: serverTimestamp() }));
  // 전체 비우기는 시작일이 오늘인 새 레이드일 때만
  await assertFails(setDoc(refB, validRaid({ startDate: '2026-12-01', contributions: {}, updatedBy: BOB })));
  await assertSucceeds(setDoc(refB, validRaid({ startDate: KST_TODAY, contributions: {}, logs: ['새 레이드'], updatedBy: BOB })));
  await assertSucceeds(deleteDoc(refA));
});

test('presence에 사슴·라쿤 펫과 공개 시즌 퀘스트(sharedQuests·topStat)를 저장할 수 있다', async () => {
  const base = {
    uid: ALICE,
    baseDate: TODAY,
    studying: false,
    sessionStartedAt: null,
    activityName: '',
    activityColor: '',
    todayBaseMinutes: 45,
    heartbeatAt: serverTimestamp(),
  };
  const ref = doc(db(ALICE), 'friendGroups', GROUP_ID, 'presence', ALICE);
  await assertSucceeds(setDoc(ref, {
    ...base,
    petType: 'deer',
    petStage: 3,
    sharedQuests: [{ title: '기업분석 강의', pct: 60 }],
    topStat: '📈 투자 Lv.4',
  }));
  await assertSucceeds(setDoc(ref, { ...base, petType: 'raccoon', petStage: 5, sharedQuests: null, topStat: null }));
});

test('tasks에 마일스톤 연결(questId·subId)을 선택적으로 저장할 수 있다', async () => {
  await assertSucceeds(addDoc(collection(db(ALICE), 'tasks'), {
    uid: ALICE,
    title: '마일스톤 할 일',
    dueDate: TODAY,
    timeSlot: '오후',
    questId: 'q-123',
    subId: 's-456',
    completed: false,
    createdAt: serverTimestamp(),
  }));
});
