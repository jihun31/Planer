// 앱 전용 친구 그룹 Firestore 보안 규칙 테스트 (docs/friend-groups-design.md)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  friendCheckInDoc,
  friendGoalCompleteUpdate,
  friendGoalUndoUpdate,
  friendPlanDeleteUpdate,
  friendPlanDoc,
  friendPlanRenameUpdate,
  friendPlanSlotUpdate,
  friendRestDoc,
  groupDoc,
  inviteDoc,
  memberDoc,
  memberLeaveUpdate,
  memberProfileUpdate,
  memberRejoinUpdate,
  presenceDoc,
} from '../src/features/groups/groupWrites.mjs';
import { canCheckInDate } from '../src/features/groups/groupSettlement.mjs';
import { PET_IDS } from '../src/features/pet/petModel.mjs';

const ALICE = 'fg-alice-uid';
const BOB = 'fg-bob-uid';
const STRANGER = 'fg-stranger-uid';

function kstDay(offset = 0) {
  return new Date(Date.now() + (9 - 5) * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);
}
const TODAY = kstDay(0);
const YESTERDAY = kstDay(-1);
const TWO_DAYS_AGO = kstDay(-2);
const TOMORROW = kstDay(1);

let env;
const db = (uid) => env.authenticatedContext(uid).firestore();
const guest = () => env.unauthenticatedContext().firestore();
const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));

const GROUP_ID = 'fg-study-1';
const INVITE_CODE = 'ABCD2345';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-planer-security',
    firestore: { host: '127.0.0.1', port: 8088, rules: fs.readFileSync('firestore.rules', 'utf8') },
  });
});
after(async () => { await env?.cleanup(); });

test('그룹 생성(방장) → 초대 코드 조회 → 친구 가입(배치) → 외부인 열람·열거 차단', async () => {
  const alice = db(ALICE);
  const bob = db(BOB);
  const stranger = db(STRANGER);

  // 1. 앨리스가 그룹 + 초대 코드 + 방장 멤버 문서를 배치로 생성
  const createBatch = writeBatch(alice);
  createBatch.set(doc(alice, 'friendGroups', GROUP_ID), groupDoc({
    name: '빡공방', ownerUid: ALICE, inviteCode: INVITE_CODE, createdDate: TODAY, ts: serverTimestamp(),
  }));
  createBatch.set(doc(alice, 'friendGroupInvites', INVITE_CODE), inviteDoc({
    groupId: GROUP_ID, createdBy: ALICE, ts: serverTimestamp(),
  }));
  createBatch.set(doc(alice, 'friendGroups', GROUP_ID, 'members', ALICE), memberDoc({
    uid: ALICE, displayName: '앨리스', role: 'owner', joinedDate: TODAY, inviteCode: INVITE_CODE, ts: serverTimestamp(),
  }));
  await assertSucceeds(createBatch.commit());

  // 2. 초대 코드 테이블은 get만 허용, list는 차단 (외부인이 초대 코드 전체 열거 불가)
  await assertSucceeds(getDoc(doc(bob, 'friendGroupInvites', INVITE_CODE)));
  await assertFails(getDocs(collection(bob, 'friendGroupInvites')));
  await assertFails(getDoc(doc(guest(), 'friendGroupInvites', INVITE_CODE)));

  // 3. 가입 전에는 그룹 문서와 하위 컬렉션 열람 불가
  await assertFails(getDoc(doc(stranger, 'friendGroups', GROUP_ID)));
  await assertFails(getDocs(collection(stranger, 'friendGroups', GROUP_ID, 'plans')));

  // 4. 잘못된 초대 코드로는 가입 불가
  const badJoin = writeBatch(stranger);
  badJoin.set(doc(stranger, 'friendGroups', GROUP_ID, 'members', STRANGER), memberDoc({
    uid: STRANGER, displayName: '침입자', role: 'member', joinedDate: TODAY, inviteCode: 'ZZZZ9999', ts: serverTimestamp(),
  }));
  badJoin.update(doc(stranger, 'friendGroups', GROUP_ID), { memberUids: arrayUnion(STRANGER), updatedAt: serverTimestamp() });
  await assertFails(badJoin.commit());

  // 5. 밥이 올바른 초대 코드로 가입
  const joinBatch = writeBatch(bob);
  joinBatch.set(doc(bob, 'friendGroups', GROUP_ID, 'members', BOB), memberDoc({
    uid: BOB, displayName: '밥', role: 'member', joinedDate: TODAY, inviteCode: INVITE_CODE, ts: serverTimestamp(),
  }));
  joinBatch.update(doc(bob, 'friendGroups', GROUP_ID), { memberUids: arrayUnion(BOB), updatedAt: serverTimestamp() });
  await assertSucceeds(joinBatch.commit());

  // 6. 가입 후 array-contains 쿼리로 내 그룹 목록 조회 가능, 외부인은 불가
  await assertSucceeds(getDocs(query(collection(bob, 'friendGroups'), where('memberUids', 'array-contains', BOB))));
  await assertFails(getDoc(doc(stranger, 'friendGroups', GROUP_ID)));

  // 7. 남의 프로필은 수정 불가, 본인 표시 이름 수정은 가능
  await assertSucceeds(updateDoc(doc(bob, 'friendGroups', GROUP_ID, 'members', BOB), memberProfileUpdate({ displayName: '밥(열공)', ts: serverTimestamp() })));
  await assertFails(updateDoc(doc(bob, 'friendGroups', GROUP_ID, 'members', ALICE), memberProfileUpdate({ displayName: '해킹', ts: serverTimestamp() })));
});

test('계획 등록·이름 수정·종료(과거 조작 차단: 조건 수정·문서 삭제·미래 등록일 금지)', async () => {
  const alice = db(ALICE);
  const bob = db(BOB);

  // 양심 계획과 학습 기록 자동 인증 계획 생성
  const manualRef = doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-manual');
  await assertSucceeds(setDoc(manualRef, friendPlanDoc(ALICE, {
    category: 'Daily', content: '영단어', verifyMode: 'manual',
  }, TODAY, serverTimestamp())));

  const studyRef = doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-study');
  await assertSucceeds(setDoc(studyRef, friendPlanDoc(ALICE, {
    category: 'Weekly', content: '알고리즘 60분', count: 5, verifyMode: 'study',
    targetMinutes: 60, activityId: 'act_1', activityName: '알고리즘',
  }, TODAY, serverTimestamp())));

  // 최소 1분 목표 공부 시간 허용, 0분은 차단
  await assertSucceeds(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-study-1m'), friendPlanDoc(ALICE, {
    category: 'Daily', content: '1분 공부', verifyMode: 'study',
    targetMinutes: 1, activityId: null, activityName: '전체 학습',
  }, TODAY, serverTimestamp())));
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-study-0m'), friendPlanDoc(ALICE, {
    category: 'Daily', content: '0분 공부', verifyMode: 'study',
    targetMinutes: 0, activityId: null, activityName: '전체 학습',
  }, TODAY, serverTimestamp())));

  const limitRef = doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-limit');
  await assertSucceeds(setDoc(limitRef, friendPlanDoc(ALICE, {
    category: 'Limit', content: '야식', period: 'week', limit: 2, verifyMode: 'manual',
  }, TODAY, serverTimestamp())));

  // Limit은 자동 인증(study) 불가
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-bad-limit'), {
    ...friendPlanDoc(ALICE, { category: 'Limit', content: '야식', period: 'week', limit: 2 }, TODAY, serverTimestamp()),
    verifyMode: 'study', targetMinutes: 30, activityId: null, activityName: '전체 학습',
  }));

  // 미래/과거 startDate 등록 차단
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-future'), friendPlanDoc(ALICE, {
    category: 'Daily', content: '꼼수', verifyMode: 'manual',
  }, TOMORROW, serverTimestamp())));
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-past'), friendPlanDoc(ALICE, {
    category: 'Daily', content: '꼼수', verifyMode: 'manual',
  }, YESTERDAY, serverTimestamp())));

  // 남의 이름으로 계획 생성 차단
  await assertFails(setDoc(doc(bob, 'friendGroups', GROUP_ID, 'plans', 'p-forged'), friendPlanDoc(ALICE, {
    category: 'Daily', content: '남의계획', verifyMode: 'manual',
  }, TODAY, serverTimestamp())));

  // 이름 수정은 허용, 조건 수정(count 낮추기·targetMinutes 낮추기·startDate 변경)은 차단!
  await assertSucceeds(updateDoc(studyRef, friendPlanRenameUpdate('알고리즘 1시간', serverTimestamp())));
  await assertFails(updateDoc(studyRef, { count: 1, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(studyRef, { targetMinutes: 5, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(studyRef, { startDate: TOMORROW, updatedAt: serverTimestamp() }));

  // 하루 계획 고정 칸: 버튼 인증 계획만, 칸은 언제든 켜고 끄고 바꿀 수 있다(조건 필드와 같이 바꾸는 건 차단)
  const pinnedRef = doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-pinned');
  await assertSucceeds(setDoc(pinnedRef, friendPlanDoc(ALICE, {
    category: 'Weekly', content: '헬스', count: 3, verifyMode: 'manual', planSlot: '저녁',
  }, TODAY, serverTimestamp())));
  const pinnedPlan = { category: 'Weekly', verifyMode: 'manual' };
  await assertSucceeds(updateDoc(pinnedRef, friendPlanSlotUpdate(pinnedPlan, '오전', serverTimestamp())));
  await assertSucceeds(updateDoc(pinnedRef, friendPlanSlotUpdate(pinnedPlan, '', serverTimestamp())));
  await assertFails(updateDoc(pinnedRef, { planSlot: '새벽', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(pinnedRef, { planSlot: '오후', count: 1, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(studyRef, { planSlot: '오전', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(limitRef, { planSlot: '오전', updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-pinned-study'), {
    ...friendPlanDoc(ALICE, { category: 'Daily', content: '공부', verifyMode: 'study', targetMinutes: 30, activityId: null }, TODAY, serverTimestamp()),
    planSlot: '오전',
  }));
  // planSlot이 없는 예전 계획에도 나중에 칸을 붙일 수 있다
  await seed((f) => setDoc(doc(f, 'friendGroups', GROUP_ID, 'plans', 'p-old'), {
    ownerId: ALICE, category: 'Daily', content: '예전 계획', verifyMode: 'manual', startDate: TWO_DAYS_AGO, status: 'active',
    createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
  }));
  await assertSucceeds(updateDoc(doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-old'),
    friendPlanSlotUpdate({ category: 'Daily', verifyMode: 'manual' }, '오후', serverTimestamp())));
  await assertFails(updateDoc(doc(bob, 'friendGroups', GROUP_ID, 'plans', 'p-old'), { planSlot: '저녁', updatedAt: serverTimestamp() }));

  // 계획 문서 직접 삭제 금지 (항상 status='deleted' + deletedDate=TODAY만 허용, 되살리기 금지)
  await assertFails(deleteDoc(manualRef));
  await assertFails(updateDoc(manualRef, { status: 'deleted', deletedDate: TWO_DAYS_AGO, updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(manualRef, friendPlanDeleteUpdate(TODAY, serverTimestamp())));
  await assertFails(updateDoc(manualRef, { status: 'active', deletedDate: deleteField(), updatedAt: serverTimestamp() }));
});

test('인증 기록: 양심/자동 모드 일치, 정산 마감(낮 12시) 이후 잠금, 목표 달성 배치', async () => {
  const alice = db(ALICE);
  const bob = db(BOB);

  // 시드로 이틀 전 시작된 계획을 미리 넣어둠
  await seed(async (f) => {
    const base = { ownerId: ALICE, startDate: TWO_DAYS_AGO, status: 'active', createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
    await setDoc(doc(f, 'friendGroups', GROUP_ID, 'plans', 'p-seed-manual'), { ...base, category: 'Daily', content: '운동', verifyMode: 'manual' });
    await setDoc(doc(f, 'friendGroups', GROUP_ID, 'plans', 'p-seed-study'), {
      ...base, category: 'Daily', content: '공부 60분', verifyMode: 'study', targetMinutes: 60, activityId: null, activityName: '전체 학습',
    });
    await setDoc(doc(f, 'friendGroups', GROUP_ID, 'plans', 'p-seed-goal'), {
      ...base, category: 'OneTime', content: '시험접수', deadline: TOMORROW, verifyMode: 'manual',
    });
  });

  // 오늘 양심 인증 성공 + 다른 ID로 중복 인증 차단
  const cManual = friendCheckInDoc({ id: 'p-seed-manual', category: 'Daily', verifyMode: 'manual' }, ALICE, TODAY, serverTimestamp());
  await assertSucceeds(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'checkIns', cManual.id), cManual.data));
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'checkIns', 'arbitrary-id'), cManual.data));

  // 자동 인증 계획에 수동(manual) 인증 차단 + 목표 분 미달(30분 < 60분) 차단 + 충족(75분) 성공
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'checkIns', `p-seed-study_${TODAY}`), {
    planId: 'p-seed-study', ownerId: ALICE, date: TODAY, source: 'manual', createdAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'checkIns', `p-seed-study_${TODAY}`), {
    planId: 'p-seed-study', ownerId: ALICE, date: TODAY, source: 'auto', achievedMinutes: 30, createdAt: serverTimestamp(),
  }));
  const cStudy = friendCheckInDoc({ id: 'p-seed-study', category: 'Daily', verifyMode: 'study' }, ALICE, TODAY, serverTimestamp(), { achievedMinutes: 75 });
  await assertSucceeds(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'checkIns', cStudy.id), cStudy.data));

  // 이틀 전(정산 마감 후) 및 내일 인증 차단
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'checkIns', `p-seed-manual_${TWO_DAYS_AGO}`), {
    planId: 'p-seed-manual', ownerId: ALICE, date: TWO_DAYS_AGO, source: 'manual', createdAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'checkIns', `p-seed-manual_${TOMORROW}`), {
    planId: 'p-seed-manual', ownerId: ALICE, date: TOMORROW, source: 'manual', createdAt: serverTimestamp(),
  }));

  // 어제 인증은 현재 시각이 12:00 KST 전이면 성공, 이후면 규칙에서 차단!
  const yRef = doc(alice, 'friendGroups', GROUP_ID, 'checkIns', `p-seed-manual_${YESTERDAY}`);
  const yData = { planId: 'p-seed-manual', ownerId: ALICE, date: YESTERDAY, source: 'manual', createdAt: serverTimestamp() };
  if (canCheckInDate(YESTERDAY)) {
    await assertSucceeds(setDoc(yRef, yData));
    await assertSucceeds(deleteDoc(yRef));
  } else {
    await assertFails(setDoc(yRef, yData));
  }

  // 남이 대신 인증하거나 내 인증 취소 차단
  await assertFails(deleteDoc(doc(bob, 'friendGroups', GROUP_ID, 'checkIns', cManual.id)));

  // 목표(OneTime) 달성 배치 및 되돌리기 배치
  const goalCheck = friendCheckInDoc({ id: 'p-seed-goal', category: 'OneTime', verifyMode: 'manual' }, ALICE, TODAY, serverTimestamp());
  const completeBatch = writeBatch(alice);
  completeBatch.set(doc(alice, 'friendGroups', GROUP_ID, 'checkIns', goalCheck.id), goalCheck.data);
  completeBatch.update(doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-seed-goal'), friendGoalCompleteUpdate(TODAY, serverTimestamp()));
  await assertSucceeds(completeBatch.commit());

  const undoBatch = writeBatch(alice);
  undoBatch.delete(doc(alice, 'friendGroups', GROUP_ID, 'checkIns', goalCheck.id));
  undoBatch.update(doc(alice, 'friendGroups', GROUP_ID, 'plans', 'p-seed-goal'), friendGoalUndoUpdate(serverTimestamp(), deleteField()));
  await assertSucceeds(undoBatch.commit());
});

test('휴식권 월 1회 강제 + 납부 쓰기 차단(과거 납부 기록은 읽기만)', async () => {
  const alice = db(ALICE);
  const bob = db(BOB);

  // 휴식권: 지정 문서 ID로만 가능, 잘못된 ID 거부
  const rest = friendRestDoc(ALICE, TODAY, serverTimestamp());
  await assertSucceeds(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'offDays', rest.id), rest.data));
  await assertFails(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'offDays', `${ALICE}_rest_other`), rest.data));
  await assertSucceeds(deleteDoc(doc(alice, 'friendGroups', GROUP_ID, 'offDays', rest.id)));

  // 납부 기능 삭제(2026-11-30): 옛 앱의 납부 신고·확인·반려·취소는 모두 실패하고,
  // 저장된 과거 납부 기록은 남아서 옛 앱이 계속 읽을 수 있다.
  const oldPayment = (status) => ({ payerUid: ALICE, amount: 6000, date: TODAY, memo: '카카오페이 송금', status, createdAt: serverTimestamp() });
  await assertFails(addDoc(collection(alice, 'friendGroups', GROUP_ID, 'payments'), oldPayment('pending')));
  await seed((admin) => Promise.all([
    setDoc(doc(admin, 'friendGroups', GROUP_ID, 'payments', 'old-pending'), oldPayment('pending')),
    setDoc(doc(admin, 'friendGroups', GROUP_ID, 'payments', 'old-confirmed'), { ...oldPayment('confirmed'), confirmedBy: BOB }),
  ]));
  const pendingRef = (store) => doc(store, 'friendGroups', GROUP_ID, 'payments', 'old-pending');
  await assertFails(updateDoc(pendingRef(bob), { status: 'confirmed', confirmedBy: BOB, confirmedAt: serverTimestamp() }));
  await assertFails(updateDoc(pendingRef(bob), { status: 'rejected', confirmedBy: BOB, confirmedAt: serverTimestamp() }));
  await assertFails(deleteDoc(pendingRef(alice)));
  await assertFails(deleteDoc(doc(bob, 'friendGroups', GROUP_ID, 'payments', 'old-confirmed')));
  const listed = await assertSucceeds(getDocs(collection(bob, 'friendGroups', GROUP_ID, 'payments')));
  assert.equal(listed.size, 2);
  await assertFails(getDocs(collection(db(STRANGER), 'friendGroups', GROUP_ID, 'payments')));
});

test('실시간 공부 현황(presence) 본인만 쓰기 + 그룹 탈퇴 후 재가입', async () => {
  const alice = db(ALICE);
  const bob = db(BOB);

  // 본인 공부 현황 쓰기 성공, 남의 현황 쓰기 차단
  await assertSucceeds(setDoc(doc(alice, 'friendGroups', GROUP_ID, 'presence', ALICE), presenceDoc({
    uid: ALICE, baseDate: TODAY, studying: true, sessionStartedAt: Date.now(),
    activityName: '알고리즘', activityColor: '#2563eb', todayBaseMinutes: 45, ts: serverTimestamp(),
  })));
  await assertFails(setDoc(doc(bob, 'friendGroups', GROUP_ID, 'presence', ALICE), presenceDoc({
    uid: ALICE, baseDate: TODAY, studying: false, todayBaseMinutes: 0, ts: serverTimestamp(),
  })));
  await assertSucceeds(getDoc(doc(bob, 'friendGroups', GROUP_ID, 'presence', ALICE)));

  // 펫 공유: 새 모양(petType·petStage)과 이전 버전 모양(두 필드 없음)을 모두 받는다.
  const alicePresence = doc(alice, 'friendGroups', GROUP_ID, 'presence', ALICE);
  const base = { uid: ALICE, baseDate: TODAY, studying: false, todayBaseMinutes: 30 };
  // 앱에서 없앤 plant·fire도 이전 버전 앱이 아직 공유하므로 계속 받는다.
  for (const type of [...PET_IDS, 'plant', 'fire']) {
    await assertSucceeds(setDoc(alicePresence, presenceDoc({ ...base, pet: { type, stage: 5 }, ts: serverTimestamp() })));
  }
  await assertSucceeds(setDoc(alicePresence, presenceDoc({ ...base, pet: { type: 'owl', stage: 0 }, ts: serverTimestamp() })));
  await assertSucceeds(setDoc(alicePresence, presenceDoc({ ...base, pet: null, ts: serverTimestamp() })));
  const legacy = presenceDoc({ ...base, ts: serverTimestamp() });
  delete legacy.petType;
  delete legacy.petStage;
  delete legacy.recentMinutes;
  await assertSucceeds(setDoc(alicePresence, legacy));
  const withPet = (petType, petStage) => setDoc(alicePresence, { ...legacy, petType, petStage });
  await assertFails(withPet('unicorn', 2));
  await assertFails(withPet('cat', 6));
  await assertFails(withPet('cat', -1));
  await assertFails(withPet('cat', 2.5));
  await assertFails(withPet('cat', '3'));
  await assertFails(setDoc(alicePresence, { ...legacy, petGoalMinutes: 120 }));

  // 최근 7일 하루 총 공부 시간: 새 모양(7칸 정수 0~1440)·null·필드 없음(이전 버전)을 모두 받는다.
  await assertSucceeds(setDoc(alicePresence, presenceDoc({
    ...base, pet: { type: 'owl', stage: 2 }, recentMinutes: [0, 1440, 30, 0, 75, 120, 0], ts: serverTimestamp(),
  })));
  await assertSucceeds(setDoc(alicePresence, presenceDoc({ ...base, recentMinutes: null, ts: serverTimestamp() })));
  const withRecent = (recentMinutes) => setDoc(alicePresence, { ...legacy, recentMinutes });
  await assertSucceeds(withRecent([1, 2, 3, 4, 5, 6, 30]));
  await assertFails(withRecent([1, 2, 3, 4, 5, 6])); // 6칸
  await assertFails(withRecent([1, 2, 3, 4, 5, 6, 7, 8])); // 8칸
  await assertFails(withRecent([1, 2, 3, 4, 5, 6, 1441]));
  await assertFails(withRecent([-1, 2, 3, 4, 5, 6, 7]));
  await assertFails(withRecent([1, 2, 3, 4.5, 5, 6, 7]));
  await assertFails(withRecent([1, 2, 3, '4', 5, 6, 7]));
  await assertFails(withRecent({ '2026-11-29': 30 }));
  await assertFails(withRecent('30,30'));

  // 밥이 그룹 탈퇴 (memberUids에서 본인 제거 + members/{bob}.status='left')
  const leaveBatch = writeBatch(bob);
  leaveBatch.update(doc(bob, 'friendGroups', GROUP_ID), { memberUids: arrayRemove(BOB), updatedAt: serverTimestamp() });
  leaveBatch.update(doc(bob, 'friendGroups', GROUP_ID, 'members', BOB), memberLeaveUpdate(serverTimestamp()));
  await assertSucceeds(leaveBatch.commit());

  // 탈퇴 후에는 그룹 데이터 읽기 차단 (본인 members 문서 get만 재가입 확인용으로 허용)
  await assertFails(getDoc(doc(bob, 'friendGroups', GROUP_ID)));
  await assertSucceeds(getDoc(doc(bob, 'friendGroups', GROUP_ID, 'members', BOB)));

  // 초대 코드로 재가입 (joinedDate·과거 기록 유지)
  const rejoinBatch = writeBatch(bob);
  rejoinBatch.update(doc(bob, 'friendGroups', GROUP_ID, 'members', BOB), memberRejoinUpdate({
    inviteCode: INVITE_CODE, displayName: '밥(복귀)', ts: serverTimestamp(),
  }));
  rejoinBatch.update(doc(bob, 'friendGroups', GROUP_ID), { memberUids: arrayUnion(BOB), updatedAt: serverTimestamp() });
  await assertSucceeds(rejoinBatch.commit());
  await assertSucceeds(getDoc(doc(bob, 'friendGroups', GROUP_ID)));
});
