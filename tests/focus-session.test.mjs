// 같이 집중 세션 순수 로직 단위 테스트 (src/features/groups/focusSessionModel.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FOCUS_THEMES,
  emojiFloatKeys,
  focusAgain,
  focusAlertText,
  focusChatDoc,
  focusChatLog,
  focusFloatSpot,
  focusFlame,
  focusJoinDoc,
  focusLengthError,
  focusStage,
  focusPhase,
  focusSessionDoc,
  focusSessionTimes,
  focusStartOffset,
  focusTitleError,
  formatCountdown,
  nextFocusEventMs,
  participantFocus,
  seatSlots,
  seatStatus,
  sessionParticipants,
  shouldAlertFocus,
  shouldAutoJoin,
  stoppedRunCredit,
} from '../src/features/groups/focusSessionModel.mjs';
import { importService } from './helpers/fake-modules.mjs';

const MIN = 60 * 1000;
const T0 = Date.UTC(2026, 11, 10, 12, 0, 0);
const ts = (ms) => ({ toMillis: () => ms });
const session = (extra = {}) => ({
  ...focusSessionDoc({ sessionId: 's1', title: '벼락치기 클럽', hostUid: 'jimin', hostName: '지민', durationMin: 50, startOffsetSec: 300, ts: ts(T0) }),
  ...extra,
});
const START = T0 + 5 * MIN;
const END = START + 50 * MIN;

test('세션 이름·길이 검사: 이름 1~20자, 길이 1분 이상 정수(4자리까지)', () => {
  assert.equal(focusTitleError('벼락치기 클럽'), '');
  assert.ok(focusTitleError('   '));
  assert.ok(focusTitleError('가'.repeat(21)));
  for (const ok of ['1', '4', '25', '181', '1000', '9999', ' 60 ']) assert.equal(focusLengthError(ok), '', ok);
  for (const bad of ['0', '00', '', '6.5', '-10', 'abc', '10000']) assert.ok(focusLengthError(bad), bad);
});

test('시작 시점: 지금·5분·10분 후, 직접 입력은 지금부터 몇 분 뒤(1~1440분)', () => {
  assert.deepEqual(focusStartOffset('now', ''), { sec: 0, error: '' });
  assert.deepEqual(focusStartOffset('5', ''), { sec: 300, error: '' });
  assert.deepEqual(focusStartOffset('10', ''), { sec: 600, error: '' });
  assert.deepEqual(focusStartOffset('custom', '45'), { sec: 2700, error: '' });
  assert.deepEqual(focusStartOffset('custom', '1440'), { sec: 86400, error: '' });
  for (const bad of ['0', '', '1441', '21:30', '6.5', '-5', 'abc']) assert.ok(focusStartOffset('custom', bad).error, bad);
  assert.ok(focusStartOffset('hour', '').error, '"정각에" 같은 없는 선택지는 받지 않는다');
});

test('세션 시각은 서버 createdAt + 시작 초 + 길이, 단계는 로비 → 진행 → 끝(저절로 닫히지 않음)', () => {
  const s = session();
  assert.deepEqual(focusSessionTimes(s), { startMs: START, endMs: END, durationMs: 50 * MIN });
  assert.equal(focusPhase(null, T0), 'none');
  assert.equal(focusPhase({ ...s, createdAt: null }, T0), 'none');
  assert.equal(focusPhase(s, START - 1), 'lobby');
  assert.equal(focusPhase(s, START), 'live');
  assert.equal(focusPhase(s, END - 1), 'live');
  assert.equal(focusPhase(s, END), 'done');
  // 바로 시작: 시작 시각을 누른 때(startedAt)로 당기고, 길이는 그때부터 잰다
  const started = session({ startedAt: ts(T0 + MIN) });
  assert.deepEqual(focusSessionTimes(started), { startMs: T0 + MIN, endMs: T0 + 51 * MIN, durationMs: 50 * MIN });
  assert.equal(focusPhase(started, T0 + 2 * MIN), 'live');
  assert.equal(formatCountdown(4 * MIN + 30 * 1000), '04:30');
  assert.equal(formatCountdown(90 * MIN), '1:30:00');
  assert.equal(formatCountdown(-5), '00:00');
});

test('장면 단계는 지난 시간이 5분의 1씩 쌓일 때마다 0~5, 불꽃은 집중 비율로 커지되 쉬어도 최소 불씨', () => {
  const s = session();
  assert.equal(focusStage(s, START - MIN), 0);
  assert.equal(focusStage(s, START + 10 * MIN - 1), 0);
  assert.equal(focusStage(s, START + 10 * MIN), 1);
  assert.equal(focusStage(s, START + 30 * MIN), 3);
  assert.equal(focusStage(s, END - 1), 4);
  assert.equal(focusStage(s, END + MIN), 5);
  assert.deepEqual(focusFlame(3, 4, false), { ratio: 0, scale: 0, glow: 0 });
  assert.equal(focusFlame(4, 4, true).scale, 1);
  const allAway = focusFlame(0, 4, true);
  assert.ok(allAway.scale > 0.4 && allAway.glow > 0, '전원이 쉬어도 꺼지지 않는다');
  assert.ok(focusFlame(1, 4, true).scale < focusFlame(3, 4, true).scale);
});

test('참가자 집중 시간: 저장된 집중 + 지금 켠 타이머의 세션 안 구간, 합류 전은 빼고 끝에서 자른다', () => {
  const s = session();
  const times = focusSessionTimes(s);
  const p = { ...focusJoinDoc({ uid: 'me', sessionId: 's1', ts: ts(T0 + MIN) }), focusSec: 600 };
  // 로비에서 합류, 타이머는 시작 전부터 켜 둠 → 시작 시각부터 센다
  const focus = participantFocus({ participant: p, presence: { studying: true }, runStartMs: T0, times, nowMs: START + 20 * MIN });
  assert.equal(focus.state, 'focus');
  assert.equal(focus.focusedMin, 30);
  assert.equal(focus.late, false);
  // 쉬는 중이면 막대가 멈춘다(저장된 값만)
  assert.equal(participantFocus({ participant: p, presence: { studying: false }, runStartMs: null, times, nowMs: START + 20 * MIN }).focusedMin, 10);
  // 늦게 합류: 합류 시각 이후만, 합류 전 구간(lateMs)은 빗금
  const late = { ...focusJoinDoc({ uid: 'sy', sessionId: 's1', ts: ts(START + 12 * MIN) }) };
  const lf = participantFocus({ participant: late, presence: { studying: true }, runStartMs: START, times, nowMs: START + 20 * MIN });
  assert.equal(lf.focusedMin, 8);
  assert.equal(lf.lateMs, 12 * MIN);
  assert.ok(lf.late);
  // 끝난 뒤에는 종료 시각에서 자른다
  assert.equal(participantFocus({ participant: late, presence: { studying: true }, runStartMs: START, times, nowMs: END + 3 * MIN }).focusedMin, 38);
  // 이미 더한 타이머는 다시 세지 않는다
  const counted = { ...late, focusSec: 60, countedRunStart: START };
  assert.equal(participantFocus({ participant: counted, presence: { studying: true }, runStartMs: START, times, nowMs: START + 20 * MIN }).focusedMin, 1);
});

test('타이머를 끄면 세션 안 구간만 한 번 더한다(같은 타이머 두 번 금지, 다른 세션·로비 구간 제외)', () => {
  const s = session();
  const p = focusJoinDoc({ uid: 'me', sessionId: 's1', ts: ts(T0) });
  const credit = stoppedRunCredit({ prevRunStart: START - 10 * MIN, nextRunStart: null, participant: p, session: s, nowMs: START + 15 * MIN });
  assert.deepEqual(credit, { focusSec: 15 * 60, countedRunStart: START - 10 * MIN });
  const after = { ...p, ...credit };
  assert.equal(stoppedRunCredit({ prevRunStart: START - 10 * MIN, nextRunStart: null, participant: after, session: s, nowMs: START + 16 * MIN }), null);
  assert.equal(stoppedRunCredit({ prevRunStart: T0, nextRunStart: null, participant: p, session: s, nowMs: START - MIN }), null, '로비에서 끈 타이머');
  assert.equal(stoppedRunCredit({ prevRunStart: START, nextRunStart: START, participant: p, session: s, nowMs: END }), null, '같은 타이머가 계속 켜져 있음');
  assert.equal(stoppedRunCredit({ prevRunStart: START, nextRunStart: null, participant: { ...p, sessionId: 'old' }, session: s, nowMs: END }), null);
  // 끝난 뒤에 꺼도 종료 시각까지만, 세션 길이를 넘지 않는다
  assert.equal(stoppedRunCredit({ prevRunStart: START, nextRunStart: null, participant: { ...p, focusSec: 3000 }, session: s, nowMs: END + 9 * MIN }).focusSec, 3000);
});

test('꺼진 타이머를 끝난 시각까지 기록하면 세션 안 구간을 한 번 더한다', async () => {
  const updates = [];
  const participant = { ...focusJoinDoc({ uid: 'me', sessionId: 's1', ts: ts(T0) }), uid: 'me' };
  const refs = [];
  let states, index;
  const { useFocusSessions } = await importService('src/features/groups/useFocusSessions.js', {
    useState: () => [states.shift(), () => {}], useMemo: make => make(), useCallback: fn => fn, useRef: current => (refs[index++] ??= { current }), useEffect: (run, deps) => { if (deps?.[0] === states.raw) run(); },
    updateMyFocus: async (...args) => updates.push(args),
  });
  // useFocusSessions의 상태 차례: 구독 데이터, 서버 시각 차이, 지금 시각
  const Render = data => {
    index = 0; states = [{ key: 'me|g1', data }, { uid: 'me', ms: 2000 }, END]; states.raw = data;
    return useFocusSessions({ uid: 'me', groups: [{ id: 'g1' }] });
  };
  const loaded = { g1: { session: session(), participants: [participant] } }, start = START - 10 * MIN;
  Render(loaded).creditStoppedRun(start, [[start, START + 15 * MIN - 2000]]);
  assert.deepEqual(updates.splice(0), [['g1', 'me', { focusSec: 15 * 60, countedRunStart: start }]]);
  Render(loaded);
  assert.deepEqual(updates, [], '같은 타이머를 두 번 더했다');

  // 참가자를 받기 전에 기록했으면 받은 뒤에 더하고, 이미 기록한 시간을 뺀 구간만 센다.
  refs.length = 0;
  await Promise.resolve();
  const early = Render({ g1: { session: session() } });
  early.creditStoppedRun(start + 1, [[start, START + 5 * MIN - 2000], [START + 10 * MIN - 2000, START + 15 * MIN - 2000]]);
  assert.deepEqual(updates, []);
  Render(loaded);
  assert.deepEqual(updates.splice(0), [['g1', 'me', { focusSec: 10 * 60, countedRunStart: start + 1 }]]);

  // 두 건이 함께 참가자를 기다렸으면 합쳐서 한 번에 쓰고, 그 값이 구독으로 돌아오기 전에 더한 것도 그 위에 더한다.
  refs.length = 0;
  const waiting = Render({ g1: { session: session() } }), piece = (from, to) => [[START + from * MIN - 2000, START + to * MIN - 2000]];
  waiting.creditStoppedRun(START, piece(0, 10));
  waiting.creditStoppedRun(START + 20 * MIN, piece(20, 35));
  Render(loaded);
  assert.deepEqual(updates.splice(0), [['g1', 'me', { focusSec: 25 * 60, countedRunStart: START + 20 * MIN }]]);
  Render(loaded).creditStoppedRun(START + 36 * MIN, piece(36, 38));
  assert.deepEqual(updates.map(([, , change]) => change.focusSec), [27 * 60]);
});

test('이름표 문구: 과목 공개면 활동명, 끄면 "집중 중", 쉬는 사람은 "잠깐 쉬는 중"만', () => {
  const focus = { state: 'focus', focusedMin: 12, late: false };
  assert.equal(seatStatus({ phase: 'lobby', joined: true }), '준비 완료');
  assert.equal(seatStatus({ phase: 'lobby', joined: false }), '아직 안 옴');
  assert.equal(seatStatus({ phase: 'live', joined: true, focus, activityName: '통계', showSubject: true }), '통계 · 12분째');
  assert.equal(seatStatus({ phase: 'live', joined: true, focus, activityName: '통계', showSubject: false }), '집중 중 · 12분째');
  assert.equal(seatStatus({ phase: 'live', joined: true, focus: { ...focus, late: true }, showSubject: false }), '중간 합류 · 12분째');
  assert.equal(seatStatus({ phase: 'live', joined: true, focus: { ...focus, state: 'away' }, activityName: '통계' }), '잠깐 쉬는 중');
  assert.equal(seatStatus({ phase: 'done', joined: true, focus: { ...focus, focusedMin: 46 } }), '완주 · 46분 집중');
});

test("참가자 목록은 지금 세션 것만 합류 순서대로, '한 번 더'는 먼저 누른 사람이 정한다", () => {
  const s = session();
  const list = sessionParticipants([
    { uid: 'b', sessionId: 's1', joinedAt: ts(T0 + 2) },
    { uid: 'old', sessionId: 's0', joinedAt: ts(T0) },
    { uid: 'a', sessionId: 's1', joinedAt: ts(T0 + 1) },
  ], s);
  assert.deepEqual(list.map((p) => p.uid), ['a', 'b']);
  assert.deepEqual(focusAgain([{ uid: 'a', vote: '' }]), { planner: null, count: 0 });
  const parts = [
    { uid: 'me', sessionId: 's1', vote: 'again', againAt: ts(END + 2 * MIN) },
    { uid: 'b', sessionId: 's1', vote: 'again', againAt: ts(END + MIN) },
    { uid: 'c', sessionId: 's1', vote: '' },
  ];
  assert.equal(focusAgain(parts).planner.uid, 'b', '먼저 누른 사람');
  assert.equal(focusAgain(parts).count, 2);
  assert.equal(focusAgain(parts.filter((p) => p.uid !== 'b')).planner.uid, 'me', '정하던 사람이 취소하면 다음 사람');

  const next = focusSessionDoc({ sessionId: 's2', title: '벼락치기 클럽', hostUid: 'b', hostName: '밥', durationMin: 25, startOffsetSec: 600, prevSessionId: 's1', ts: ts(END + 3 * MIN) });
  const nextStart = END + 13 * MIN;
  assert.equal(shouldAutoJoin({ session: next, myParticipant: parts[0], nowMs: END + 4 * MIN }), true, '먼저 누른 다른 사람이 열면 따라 참가');
  assert.equal(shouldAutoJoin({ session: next, myParticipant: parts[2], nowMs: END + 4 * MIN }), false, '누르지 않은 사람');
  assert.equal(shouldAutoJoin({ session: next, myParticipant: parts[0], nowMs: nextStart + 25 * MIN }), false, '끝난 세션에는 참가하지 않는다');
  assert.equal(shouldAutoJoin({ session: next, myParticipant: { ...parts[0], sessionId: 's2' }, nowMs: END + 4 * MIN }), false, '이미 참가함');
});

test('알림: 남이 연 아직 안 끝난 세션, 내가 참가하지 않았을 때만', () => {
  const s = session();
  assert.equal(shouldAlertFocus({ session: s, myUid: 'me', myParticipant: null, nowMs: T0 }), true);
  assert.equal(shouldAlertFocus({ session: s, myUid: 'jimin', myParticipant: null, nowMs: T0 }), false);
  assert.equal(shouldAlertFocus({ session: { ...s, notify: true }, myUid: 'me', myParticipant: null, nowMs: T0 }), true);
  assert.equal(shouldAlertFocus({ session: { ...s, notify: false }, myUid: 'me', myParticipant: null, nowMs: T0 }), false, '알리지 않기로 연 세션');
  assert.equal(shouldAlertFocus({ session: s, myUid: 'me', myParticipant: { sessionId: 's1' }, nowMs: T0 }), false);
  assert.equal(shouldAlertFocus({ session: s, myUid: 'me', myParticipant: null, nowMs: END }), false);
  const clock = (ms) => new Date(ms).toISOString().slice(11, 16);
  const text = focusAlertText(s, T0, clock);
  assert.equal(text, "🔥 지민님이 '벼락치기 클럽' 같이 집중을 열었어요 · 50분 · 12:05 시작");
  assert.ok(focusAlertText({ ...s, hostName: '가'.repeat(30), title: '나'.repeat(20), durationMin: 180 }, T0, clock).length <= 120);
  assert.match(focusAlertText({ ...s, startOffsetSec: 0 }, T0, clock), /지금 시작$/);
});

test('자리 배치: 넓은 폭 7자리·좁은 폭 6자리, 같은 줄 펫끼리 겹치지 않는다', () => {
  const widths = { false: { front: 16, back: 13 }, true: { front: 25, back: 20 } };
  for (const narrow of [false, true]) {
    for (let n = 1; n <= 9; n += 1) {
      const { slots, overflow } = seatSlots(n, narrow);
      assert.equal(slots.length + overflow, n);
      for (const row of [false, true]) {
        const xs = slots.filter((s) => s.back === row).map((s) => s.x).sort((a, b) => a - b);
        const width = widths[narrow][row ? 'back' : 'front'];
        for (let i = 1; i < xs.length; i += 1) {
          const sameHeight = slots.filter((s) => s.back === row && (s.x === xs[i] || s.x === xs[i - 1])).every((s, _, all) => s.b === all[0].b);
          if (sameHeight) assert.ok(xs[i] - xs[i - 1] >= width, `${narrow ? '좁은' : '넓은'} 폭 ${n}명: ${xs[i - 1]}·${xs[i]} 겹침`);
        }
        for (const x of xs) assert.ok(x - width / 2 >= 0 && x + width / 2 <= 100, `장면 밖으로 잘림: ${x}`);
      }
    }
  }
  assert.equal(seatSlots(9).overflow, 2);
  assert.equal(seatSlots(9, true).overflow, 3);
});

test('테마는 호숫가 모닥불·꽃피는 언덕·새벽 기차 여행 셋, 고른 테마를 세션에 저장한다', () => {
  assert.deepEqual(FOCUS_THEMES.map((t) => t.label), ['호숫가 모닥불', '꽃피는 언덕', '새벽 기차 여행']);
  assert.equal(session().theme, 'campfire');
  assert.equal(focusSessionDoc({ ...session(), theme: 'garden' }).theme, 'garden');
  assert.equal(focusSessionDoc({ ...session(), theme: 'train' }).theme, 'train');
  assert.equal(focusSessionDoc({ ...session(), theme: 'tower' }).theme, 'campfire');
});

test('앱 전체 훅은 시작·종료 시각에만 깬다(끝난 세션은 저절로 닫히지 않으므로 그 뒤로는 깨지 않는다)', () => {
  const s = session();
  assert.equal(nextFocusEventMs([s], T0), START);
  assert.equal(nextFocusEventMs([s], START), END);
  assert.equal(nextFocusEventMs([s], END), null);
  assert.equal(focusPhase(s, END + 24 * 60 * MIN), 'done', '하루가 지나도 끝난 세션으로 남는다');
  assert.equal(nextFocusEventMs([s, session({ startOffsetSec: 0 })], T0), START, "가장 먼저 오는 시각");
  assert.equal(nextFocusEventMs([], T0), null);
});

test('Firestore 쓰기: 세션은 그룹의 current 문서 하나, 참가자 문서는 언제나 내 uid 경로', async () => {
  const writes = [];
  let others = [['friend', 's1']];
  let current = null;
  let chat = [];
  let serverDoc = { sessionId: 'auto-id', createdAt: ts(T0), joinedAt: ts(T0), startedAt: ts(T0) };
  const pathOf = (ref) => ref.path;
  const service = await importService('src/features/groups/focusSessionService.js', {
    db: {},
    serverTimestamp: () => 'SERVER_TS',
    collection: (_db, ...parts) => ({ path: parts.join('/') }),
    doc: (base, ...parts) => (base.path !== undefined && !parts.length ? { path: `${base.path}/auto-id`, id: 'auto-id' } : { path: parts.join('/') }),
    getDocFromServer: async () => ({ data: () => serverDoc }),
    setDoc: async (ref, data) => { writes.push(['set', pathOf(ref), data]); },
    updateDoc: async (ref, data) => { writes.push(['update', pathOf(ref), data]); },
    deleteDoc: async (ref) => { writes.push(['delete', pathOf(ref)]); },
    writeBatch: () => ({ delete: (ref) => writes.push(['batch-delete', pathOf(ref)]), commit: async () => {} }),
    getDocs: async (col) => ({
      docs: (col.path.endsWith('focusChat') ? chat : others).map(([id, sessionId]) => ({ id, ref: { path: `${col.path}/${id}` }, data: () => ({ sessionId }) })),
    }),
    addDoc: async (ref, data) => { writes.push(['add', pathOf(ref), data]); },
    increment: (n) => ({ increment: n }),
    query: (ref) => ref,
    where: () => null,
    runTransaction: async (_db, fn) => fn({
      get: async () => (current ? { exists: () => true, data: () => current } : { exists: () => false }),
      set: (ref, data) => writes.push(['tx', pathOf(ref), data]),
      update: (ref, data) => writes.push(['tx-update', pathOf(ref), data]),
      delete: (ref) => writes.push(['tx-delete', pathOf(ref)]),
    }),
    onSnapshot: () => () => {},
  });
  const offset = await service.openFocusSession('g1', { uid: 'me', hostName: '나', title: '공부', durationMin: 25, startOffsetSec: 0, showSubject: false, notify: false, pet: null });
  assert.ok(Math.abs(offset - (T0 - Date.now())) < 5000, '방금 연 세션의 서버 시각으로 시계 차이를 잰다');
  assert.deepEqual(writes.map(([kind, path]) => [kind, path]), [['tx', 'friendGroups/g1/focusSessions/current'], ['tx', 'friendGroups/g1/focusParticipants/me']]);
  assert.equal(writes[0][2].hostUid, 'me');
  assert.equal(writes[0][2].prevSessionId, null);
  assert.equal(writes[0][2].notify, false);
  assert.equal(writes[1][2].showSubject, false);
  assert.equal(writes[1][2].joinedAt, 'SERVER_TS');
  writes.length = 0;
  // 서버에서 읽은 문서가 아직 지난 세션이면(createdAt이 지난 세션 것) 시계 차이를 재지 않는다
  serverDoc = { sessionId: 'old', createdAt: ts(T0 - 40 * MIN) };
  assert.equal(await service.openFocusSession('g1', { uid: 'me', hostName: '나', title: '공부', durationMin: 25, startOffsetSec: 0 }), null);
  serverDoc = { sessionId: 'auto-id', createdAt: ts(T0), joinedAt: ts(T0), startedAt: ts(T0) };
  writes.length = 0;
  // 새 세션을 연 사람이 지난 세션 채팅을 치운다(자동 ID 'auto-id'가 새 세션)
  chat = [['m1', 'old'], ['m2', 'auto-id']];
  await service.openFocusSession('g1', { uid: 'me', hostName: '나', title: '공부', durationMin: 25, startOffsetSec: 0, replaceSessionId: null });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(writes.filter(([kind]) => kind === 'batch-delete'), [['batch-delete', 'friendGroups/g1/focusChat/m1']]);
  chat = [];
  writes.length = 0;
  current = session();
  await assert.rejects(service.openFocusSession('g1', { uid: 'me', hostName: '나', title: '공부', durationMin: 25, startOffsetSec: 0, replaceSessionId: null }),
    { code: 'focus-open-taken' }, '보던 화면 뒤에 다른 친구가 연 세션은 덮어쓰지 않는다');
  await assert.rejects(service.openFocusSession('g1', { uid: 'me', hostName: '나', title: '공부', durationMin: 25, startOffsetSec: 0, replaceSessionId: 's0', again: true }),
    { code: 'focus-open-taken' });
  assert.equal(writes.length, 0);
  await service.openFocusSession('g1', { uid: 'me', hostName: '나', title: '공부', durationMin: 40, startOffsetSec: 300, replaceSessionId: 's1', again: true });
  assert.equal(writes[0][2].prevSessionId, 's1', "'한 번 더'로 연 세션");
  assert.equal(writes[0][2].durationMin, 40);
  writes.length = 0;
  await service.joinFocusSession('g1', { uid: 'me', sessionId: 's1', showSubject: true });
  await service.throwFocusEmoji('g1', 'me', '🔥', 7);
  await service.updateMyFocus('g1', 'me', { showSubject: false });
  await service.updateMyFocus('g1', 'me', { vote: 'again' });
  await service.updateMyFocus('g1', 'me', { vote: '' });
  assert.equal(await service.leaveFocusSession('g1', 'me', 's1'), false, '남은 사람이 있으면 세션은 그대로');
  assert.ok(writes.every(([, path]) => path === 'friendGroups/g1/focusParticipants/me'), JSON.stringify(writes));
  assert.deepEqual(writes[1][2], { emoji: '🔥', emojiAt: 'SERVER_TS', emojiCount: { increment: 7 }, updatedAt: 'SERVER_TS' }, '연타한 수만큼 한 번에 늘린다');
  assert.equal(writes[2][2].showSubject, false);
  assert.equal(writes[3][2].againAt, 'SERVER_TS', "'한 번 더'를 누른 시각");
  assert.equal(writes[4][2].againAt, null);
  writes.length = 0;
  others = [['me', 's1'], ['friend', 'old-session']];
  assert.equal(await service.leaveFocusSession('g1', 'me', 's1'), true, '마지막 참가자가 나가면 세션을 닫는다');
  assert.deepEqual(writes, [['tx-delete', 'friendGroups/g1/focusParticipants/me'], ['tx-delete', 'friendGroups/g1/focusSessions/current']]);
  writes.length = 0;
  // 바로 시작: 보던 세션이면 시작 시각만 서버 시각으로 찍는다
  current = session();
  await service.startFocusNow('g1', 's1');
  assert.deepEqual(writes, [['tx-update', 'friendGroups/g1/focusSessions/current', { startedAt: 'SERVER_TS' }]]);
  writes.length = 0;
  await assert.rejects(service.startFocusNow('g1', 's0'), { code: 'focus-session-changed' });
  current = session({ startedAt: ts(T0) });
  await service.startFocusNow('g1', 's1');
  assert.equal(writes.length, 0, '이미 시작했으면 다시 쓰지 않는다');
  await service.sendFocusChat('g1', { uid: 'me', sessionId: 's1', text: '  수고\n했어  ' });
  assert.deepEqual(writes, [['add', 'friendGroups/g1/focusChat', { uid: 'me', sessionId: 's1', text: '수고 했어', createdAt: 'SERVER_TS' }]], '채팅은 한 줄씩 새 문서로 쌓인다');
});

test('채팅은 지금 세션 것만 보낸 순서대로, 내 이모지는 빼고 친구가 늘린 수만큼 띄운다', () => {
  assert.equal(focusChatDoc({ uid: 'a', sessionId: 's1', text: '가'.repeat(120), ts: 'T' }).text.length, 100);
  const log = focusChatLog([
    { id: 'c', sessionId: 's1', createdAt: null },
    { id: 'b', sessionId: 's1', createdAt: ts(T0 + 2) },
    { id: 'old', sessionId: 's0', createdAt: ts(T0) },
    { id: 'a', sessionId: 's1', createdAt: ts(T0 + 1) },
  ], 's1');
  assert.deepEqual(log.map((m) => m.id), ['a', 'b', 'c'], '서버 시각이 아직 없는 내 메시지는 맨 뒤');
  const parts = [
    { uid: 'me', emoji: '🔥', emojiCount: 3 },
    { uid: 'b', emoji: '👏', emojiCount: 2 },
    { uid: 'c', emoji: '', emojiCount: 0 },
    { uid: 'd', emoji: '✨', emojiCount: 45 },
  ];
  const keys = emojiFloatKeys(parts, 'me');
  assert.deepEqual(keys.filter((k) => k.startsWith('b:')), ['b:1', 'b:2']);
  assert.ok(!keys.some((k) => k.startsWith('me:')), '내 이모지는 누를 때 바로 띄운다');
  assert.equal(keys.filter((k) => k.startsWith('d:')).length, 30, '한 번에 띄우는 수는 참가자마다 30개까지');
  assert.ok(keys.includes('d:45') && keys.includes('d:16') && !keys.includes('d:15'));
});

test('연타한 이모지는 장면 곳곳에 고르게 흩어진다', () => {
  for (const who of ['me', 'friend-uid']) {
    const spots = Array.from({ length: 30 }, (_, i) => focusFloatSpot(`${who}:${i + 1}`));
    for (const s of spots) assert.ok(s.left >= 6 && s.left <= 90 && s.bottom >= 6 && s.bottom <= 70, JSON.stringify(s));
    // 장면을 가로 3 × 세로 3칸으로 나누면 30개가 모든 칸에 들어간다(한쪽에 몰리지 않음)
    const cells = new Set(spots.map((s) => `${Math.floor((s.left - 6) / 28)}:${Math.floor((s.bottom - 6) / (64 / 3))}`));
    assert.equal(cells.size, 9, `${who}: ${[...cells]}`);
    // 연달아 던진 두 개는 서로 떨어져 있다
    for (let i = 1; i < spots.length; i += 1) {
      assert.ok(Math.hypot(spots[i].left - spots[i - 1].left, spots[i].bottom - spots[i - 1].bottom) > 15, `${who} ${i}: 너무 가깝다`);
    }
  }
  assert.notDeepEqual(focusFloatSpot('a:1'), focusFloatSpot('b:1'), '사람마다 시작점이 다르다');
});
