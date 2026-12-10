// 같이 집중 세션 순수 로직 단위 테스트 (src/features/groups/focusSessionModel.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FOCUS_BREAK_MS,
  FOCUS_THEMES,
  focusAlertText,
  focusFlame,
  focusJoinDoc,
  focusLengthError,
  focusLogCount,
  focusPhase,
  focusSessionDoc,
  focusSessionTimes,
  focusStartOffset,
  focusTitleError,
  focusVotes,
  formatCountdown,
  nextFocusEventMs,
  participantFocus,
  rolloverSessionDoc,
  seatSlots,
  seatStatus,
  sessionParticipants,
  shouldAlertFocus,
  shouldAutoJoin,
  shouldRollover,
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

test('세션 이름·길이 검사: 이름 1~20자, 길이 5~180분 정수', () => {
  assert.equal(focusTitleError('벼락치기 클럽'), '');
  assert.ok(focusTitleError('   '));
  assert.ok(focusTitleError('가'.repeat(21)));
  for (const ok of ['5', '25', '180', ' 60 ']) assert.equal(focusLengthError(ok), '', ok);
  for (const bad of ['4', '181', '0', '', '6.5', '-10', 'abc', '1000']) assert.ok(focusLengthError(bad), bad);
});

test('시작 시점: 지금·5분·10분 후, 직접 입력은 24시간 안의 다음 그 시각', () => {
  const now = new Date(2026, 11, 10, 21, 0, 30);
  assert.deepEqual(focusStartOffset('now', '', now), { sec: 0, error: '' });
  assert.deepEqual(focusStartOffset('5', '', now), { sec: 300, error: '' });
  assert.deepEqual(focusStartOffset('10', '', now), { sec: 600, error: '' });
  assert.equal(focusStartOffset('custom', '21:30', now).sec, 29 * 60 + 30);
  // 이미 지난 시각이면 다음 날 같은 시각(24시간 안)
  assert.equal(focusStartOffset('custom', '20:00', now).sec, 23 * 3600 - 30);
  assert.equal(focusStartOffset('custom', '21:00', now).sec, 24 * 3600 - 30);
  for (const bad of ['24:00', '9:60', '930', '', 'ab:cd']) assert.ok(focusStartOffset('custom', bad, now).error, bad);
  assert.ok(focusStartOffset('hour', '', now).error, '"정각에" 같은 없는 선택지는 받지 않는다');
});

test('세션 시각은 서버 createdAt + 시작 초 + 길이, 단계는 로비 → 진행 → 쉬는 시간 → 끝', () => {
  const s = session();
  assert.deepEqual(focusSessionTimes(s), { startMs: START, endMs: END, breakEndMs: END + FOCUS_BREAK_MS, durationMs: 50 * MIN });
  assert.equal(focusPhase(null, T0), 'none');
  assert.equal(focusPhase({ ...s, createdAt: null }, T0), 'none');
  assert.equal(focusPhase(s, START - 1), 'lobby');
  assert.equal(focusPhase(s, START), 'live');
  assert.equal(focusPhase(s, END - 1), 'live');
  assert.equal(focusPhase(s, END), 'break');
  assert.equal(focusPhase(s, END + FOCUS_BREAK_MS), 'closed');
  assert.equal(formatCountdown(4 * MIN + 30 * 1000), '04:30');
  assert.equal(formatCountdown(90 * MIN), '1:30:00');
  assert.equal(formatCountdown(-5), '00:00');
});

test('장작은 지난 시간만큼 1~5단, 불꽃은 집중 비율로 커지되 쉬어도 최소 불씨', () => {
  const s = session();
  assert.equal(focusLogCount(s, START - MIN), 1);
  assert.equal(focusLogCount(s, START + 1), 1);
  assert.equal(focusLogCount(s, START + 10 * MIN + 1), 2);
  assert.equal(focusLogCount(s, START + 30 * MIN), 3);
  assert.equal(focusLogCount(s, END + MIN), 5);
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

test('이름표 문구: 과목 공개면 활동명, 끄면 "집중 중", 쉬는 사람은 "잠깐 쉬는 중"만', () => {
  const focus = { state: 'focus', focusedMin: 12, late: false };
  assert.equal(seatStatus({ phase: 'lobby', joined: true }), '준비 완료');
  assert.equal(seatStatus({ phase: 'lobby', joined: false }), '아직 안 옴');
  assert.equal(seatStatus({ phase: 'live', joined: true, focus, activityName: '통계', showSubject: true }), '통계 · 12분째');
  assert.equal(seatStatus({ phase: 'live', joined: true, focus, activityName: '통계', showSubject: false }), '집중 중 · 12분째');
  assert.equal(seatStatus({ phase: 'live', joined: true, focus: { ...focus, late: true }, showSubject: false }), '중간 합류 · 12분째');
  assert.equal(seatStatus({ phase: 'live', joined: true, focus: { ...focus, state: 'away' }, activityName: '통계' }), '잠깐 쉬는 중');
  assert.equal(seatStatus({ phase: 'break', joined: true, focus: { ...focus, focusedMin: 46 } }), '완주 · 46분 집중');
});

test('참가자 목록은 지금 세션 것만 합류 순서대로, 투표는 과반일 때만 이어 연다', () => {
  const s = session();
  const list = sessionParticipants([
    { uid: 'b', sessionId: 's1', joinedAt: ts(T0 + 2) },
    { uid: 'old', sessionId: 's0', joinedAt: ts(T0) },
    { uid: 'a', sessionId: 's1', joinedAt: ts(T0 + 1) },
  ], s);
  assert.deepEqual(list.map((p) => p.uid), ['a', 'b']);
  assert.deepEqual(focusVotes([{ vote: 'again' }, { vote: 'again' }, { vote: 'stop' }, { vote: '' }]), { yes: 2, no: 1, majority: false });
  assert.equal(focusVotes([{ vote: 'again' }, { vote: 'again' }, { vote: 'stop' }]).majority, true);

  const parts = [
    { uid: 'me', sessionId: 's1', vote: 'again', joinedAt: ts(T0) },
    { uid: 'b', sessionId: 's1', vote: 'again', joinedAt: ts(T0) },
    { uid: 'c', sessionId: 's1', vote: 'stop', joinedAt: ts(T0) },
  ];
  const breakEnd = END + FOCUS_BREAK_MS;
  assert.equal(shouldRollover({ session: s, participants: parts, myUid: 'me', nowMs: breakEnd - 1 }), false, '쉬는 시간 중에는 아직');
  assert.equal(shouldRollover({ session: s, participants: parts, myUid: 'me', nowMs: breakEnd }), true);
  assert.equal(shouldRollover({ session: s, participants: parts, myUid: 'c', nowMs: breakEnd }), false, '반대한 사람은 열지 않는다');
  assert.equal(shouldRollover({ session: s, participants: parts, myUid: 'me', nowMs: breakEnd + 3 * MIN }), false, '한참 뒤에는 열지 않는다');

  const next = rolloverSessionDoc(s, 's2', ts(breakEnd));
  assert.equal(next.title, s.title);
  assert.equal(next.hostUid, 'jimin');
  assert.equal(next.startOffsetSec, 0);
  assert.equal(next.prevSessionId, 's1');
  assert.equal(shouldAutoJoin({ session: next, myParticipant: parts[0], nowMs: breakEnd + 1 }), true);
  assert.equal(shouldAutoJoin({ session: next, myParticipant: parts[2], nowMs: breakEnd + 1 }), false);
});

test('알림: 남이 연 아직 안 끝난 세션, 내가 참가하지 않았을 때만', () => {
  const s = session();
  assert.equal(shouldAlertFocus({ session: s, myUid: 'me', myParticipant: null, nowMs: T0 }), true);
  assert.equal(shouldAlertFocus({ session: s, myUid: 'jimin', myParticipant: null, nowMs: T0 }), false);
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

test('테마는 모닥불만 열려 있고 나머지는 준비 중', () => {
  assert.deepEqual(FOCUS_THEMES.filter((t) => t.ready).map((t) => t.id), ['campfire']);
  assert.ok(FOCUS_THEMES.length >= 3);
  assert.equal(session().theme, 'campfire');
});

test('앱 전체 훅은 시작·종료·쉬는 시간 끝에만 깨고, 이어 열기를 기다리는 동안만 5초마다 깬다', () => {
  const s = session();
  assert.equal(nextFocusEventMs([s], T0), START);
  assert.equal(nextFocusEventMs([s], START), END);
  assert.equal(nextFocusEventMs([s], END), END + FOCUS_BREAK_MS);
  assert.equal(nextFocusEventMs([s], END + FOCUS_BREAK_MS), END + FOCUS_BREAK_MS + 5000);
  assert.equal(nextFocusEventMs([s], END + FOCUS_BREAK_MS + 3 * MIN), null);
  assert.equal(nextFocusEventMs([s, session({ startOffsetSec: 0 })], T0), START, "가장 먼저 오는 시각");
  assert.equal(nextFocusEventMs([], T0), null);
});

test('Firestore 쓰기: 세션은 그룹의 current 문서 하나, 참가자 문서는 언제나 내 uid 경로', async () => {
  const writes = [];
  let others = [['friend', 's1']];
  const pathOf = (ref) => ref.path;
  const service = await importService('src/features/groups/focusSessionService.js', {
    db: {},
    serverTimestamp: () => 'SERVER_TS',
    collection: (_db, ...parts) => ({ path: parts.join('/') }),
    doc: (base, ...parts) => (base.path !== undefined && !parts.length ? { path: `${base.path}/auto-id`, id: 'auto-id' } : { path: parts.join('/') }),
    getDoc: async (ref) => ({ data: () => ({ createdAt: ts(T0), joinedAt: ts(T0) }), path: ref.path }),
    setDoc: async (ref, data) => { writes.push(['set', pathOf(ref), data]); },
    updateDoc: async (ref, data) => { writes.push(['update', pathOf(ref), data]); },
    deleteDoc: async (ref) => { writes.push(['delete', pathOf(ref)]); },
    writeBatch: () => ({ set: (ref, data) => writes.push(['batch', pathOf(ref), data]), commit: async () => {} }),
    getDocs: async () => ({ docs: others.map(([id, sessionId]) => ({ id, data: () => ({ sessionId }) })) }),
    runTransaction: async (_db, fn) => fn({
      get: async () => ({ exists: () => true, data: () => session() }),
      set: (ref, data) => writes.push(['tx', pathOf(ref), data]),
      delete: (ref) => writes.push(['tx-delete', pathOf(ref)]),
    }),
    onSnapshot: () => () => {},
  });
  await service.openFocusSession('g1', { uid: 'me', hostName: '나', title: '공부', durationMin: 25, startOffsetSec: 0, showSubject: false, pet: null });
  assert.deepEqual(writes.map(([kind, path]) => [kind, path]), [['batch', 'friendGroups/g1/focusSessions/current'], ['batch', 'friendGroups/g1/focusParticipants/me']]);
  assert.equal(writes[0][2].hostUid, 'me');
  assert.equal(writes[1][2].showSubject, false);
  assert.equal(writes[1][2].joinedAt, 'SERVER_TS');
  writes.length = 0;
  await service.joinFocusSession('g1', { uid: 'me', sessionId: 's1', showSubject: true });
  await service.updateMyFocus('g1', 'me', { emoji: '🔥' });
  await service.updateMyFocus('g1', 'me', { note: '  한 줄\n끝  ' });
  assert.equal(await service.leaveFocusSession('g1', 'me', 's1'), false, '남은 사람이 있으면 세션은 그대로');
  assert.ok(writes.every(([, path]) => path === 'friendGroups/g1/focusParticipants/me'), JSON.stringify(writes));
  assert.equal(writes[1][2].emojiAt, 'SERVER_TS');
  assert.equal(writes[2][2].note, '한 줄 끝');
  writes.length = 0;
  others = [['me', 's1'], ['friend', 'old-session']];
  assert.equal(await service.leaveFocusSession('g1', 'me', 's1'), true, '마지막 참가자가 나가면 세션을 닫는다');
  assert.deepEqual(writes, [['tx-delete', 'friendGroups/g1/focusParticipants/me'], ['tx-delete', 'friendGroups/g1/focusSessions/current']]);
  writes.length = 0;
  assert.equal(await service.rolloverFocusSession('g1', 'other'), null, '이미 다른 세션이면 쓰지 않는다');
  assert.equal(writes.length, 0);
  assert.ok(await service.rolloverFocusSession('g1', 's1'));
  assert.equal(writes[0][2].prevSessionId, 's1');
});
