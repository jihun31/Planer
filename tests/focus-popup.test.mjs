// 같이 집중 · 세션 팝업 타이머 순수 로직 (docs/intent/2026-12-11_같이-집중-세션-팝업.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  focusEndNotice, focusPopupChoice, focusPopupChoices, focusPopupClock, focusPopupView, focusRestLine,
  lastStudyActivityId, liveFocusKeys, pickFocusPopup,
} from '../src/features/groups/focusPopupModel.mjs';

const T0 = Date.UTC(2026, 11, 11, 12, 0, 0);
const MIN = 60000;
// 세션 시작 = createdAt + startOffsetSec, 길이 durationMin
const session = (id, { created = T0, offsetSec = 0, minutes = 25, title = '벼락치기' } = {}) => ({
  sessionId: id, title, durationMin: minutes, startOffsetSec: offsetSec, createdAt: created, hostUid: 'host',
});
const entry = (s, mineSessionId = s?.sessionId) => ({ ready: true, session: s, participants: [], mine: mineSessionId ? { uid: 'me', sessionId: mineSessionId } : null });

test('시계: 끝나기 전에는 남은 시간(올림), 끝난 뒤에는 +지난 시간', () => {
  const end = T0 + 25 * MIN;
  assert.deepEqual(focusPopupClock(end, T0), { ended: false, text: '25:00' });
  assert.deepEqual(focusPopupClock(end, end - 4500), { ended: false, text: '00:05' });
  assert.deepEqual(focusPopupClock(end, end - 1), { ended: false, text: '00:01' });
  assert.deepEqual(focusPopupClock(end, end), { ended: true, text: '+00:00' });
  assert.deepEqual(focusPopupClock(end, end + 3 * MIN + 999), { ended: true, text: '+03:00' });
  assert.equal(focusPopupClock(end, end + 3600 * 1000 + 5000).text, '+1:00:05');
  assert.equal(focusRestLine(focusPopupClock(end, end - 12 * MIN)), '🔥 세션 12:00 남음');
  assert.equal(focusRestLine(focusPopupClock(end, end + 1)), '🔥 세션 끝');
});

test('팝업은 참가한 진행 중 세션만: 로비·참가 안 함·다른 세션 참가자는 띄우지 않는다', () => {
  const lobby = session('a', { offsetSec: 300 });
  assert.equal(pickFocusPopup({ byGroup: { g: entry(lobby) }, nowMs: T0 + MIN }), null, '로비 중에는 띄우지 않는다');
  const got = pickFocusPopup({ byGroup: { g: entry(lobby) }, nowMs: T0 + 5 * MIN });
  assert.deepEqual(got, { key: 'g/a', groupId: 'g', sessionId: 'a', title: '벼락치기', durationMin: 25, startMs: T0 + 5 * MIN, endMs: T0 + 30 * MIN });
  assert.equal(pickFocusPopup({ byGroup: { g: entry(session('a'), null) }, nowMs: T0 + MIN }), null, '참가하지 않았다');
  assert.equal(pickFocusPopup({ byGroup: { g: entry(session('b'), 'a') }, nowMs: T0 + MIN }), null, '이전 세션의 참가자 문서');
  assert.equal(pickFocusPopup({ byGroup: { g: entry({ ...session('a'), createdAt: null }) }, nowMs: T0 }), null, '서버 시각을 아직 받지 못했다');
  // 늦게 합류해도 합류 즉시(참가자 문서가 생기면)
  assert.equal(pickFocusPopup({ byGroup: { g: entry(session('a')) }, nowMs: T0 + 20 * MIN })?.key, 'g/a');
  // 여럿이면 먼저 끝나는 세션
  const two = { g1: entry(session('long', { minutes: 90 })), g2: entry(session('short', { minutes: 25 })) };
  assert.equal(pickFocusPopup({ byGroup: two, nowMs: T0 + MIN }).key, 'g2/short');
  assert.deepEqual(liveFocusKeys(two, T0 + MIN).sort(), ['g1/long', 'g2/short']);
  assert.deepEqual(liveFocusKeys(two, T0 + 30 * MIN), ['g1/long']);
});

test('끝난 세션은 진행 중에 본 적이 있고 아직 닫지 않았을 때만 남는다', () => {
  const byGroup = { g: entry(session('a')) };
  const after = T0 + 40 * MIN;
  assert.equal(pickFocusPopup({ byGroup, nowMs: after }), null, '진행 중을 본 적 없이 이미 끝났다');
  assert.equal(pickFocusPopup({ byGroup, nowMs: after, seen: ['g/a'] })?.key, 'g/a');
  assert.equal(pickFocusPopup({ byGroup, nowMs: after, seen: ['g/a'], closed: ['g/a'] }), null, '끝난 뒤 정지·닫기를 했다');
  // 진행 중인 세션이 끝난 세션보다 먼저
  const mixed = { g: entry(session('a')), h: entry(session('b', { created: T0 + 30 * MIN })) };
  assert.equal(pickFocusPopup({ byGroup: mixed, nowMs: T0 + 31 * MIN, seen: ['g/a'] }).key, 'h/b');
});

test('모양: 타이머 꺼짐(주황, 시작/다시) → 켜짐(내 활동 줄, 정지) → 끝난 뒤(초록, +초 또는 끝!·닫기)', () => {
  const base = { title: '벼락치기', durationMin: 25, endTs: T0 + 25 * MIN };
  const idle = focusPopupView({ ...base, now: T0 });
  assert.deepEqual(idle, { mode: 'waiting', name: '🔥 벼락치기', time: '25:00', label: '', button: '시작', action: 'start',
    color: '#ea580c', waiting: true, live: false, fill: true });
  assert.equal(focusPopupView({ ...base, now: T0, again: true }).button, '다시', '세션 중에 정지했다가 다시');

  const timer = { name: '수학', color: '#8b5cf6', startTs: T0 - 52 * MIN - 10000 };
  const running = focusPopupView({ ...base, now: T0 + 10 * MIN, timer });
  assert.deepEqual(running, { mode: 'running', name: '🔥 벼락치기', time: '15:00', label: '수학 · 1:02:10', button: '■ 정지', action: 'stop',
    color: '#8b5cf6', waiting: false, live: true, fill: false });
  const over = focusPopupView({ ...base, now: T0 + 28 * MIN, timer });
  assert.equal(over.time, '+03:00');
  assert.equal(over.color, '#16a34a');
  assert.equal(over.action, 'stop', '끝나도 타이머를 멈추지 않는다');

  const done = focusPopupView({ ...base, now: T0 + 28 * MIN, again: true });
  assert.deepEqual(done, { mode: 'done', name: '🔥 벼락치기', time: '끝!', label: '25분 세션 종료', button: '닫기', action: 'close',
    color: '#16a34a', waiting: false, live: false, fill: false });
  for (const view of [idle, running, done]) assert.ok(view.button.length <= 4, '버튼 글자가 두 줄이 되지 않게');
});

test('종료 알림 문구: 타이머가 돌면 계속 간다고, 꺼져 있으면 쉬라고', () => {
  assert.deepEqual(focusEndNotice(25, true), { title: '🔥 25분 세션 끝!', body: '타이머는 계속 가요. 끊고 싶을 때 정지하세요.' });
  assert.deepEqual(focusEndNotice(50, false), { title: '🔥 50분 세션 끝!', body: '수고했어요. 잠시 쉬어요.' });
});

test('활동 선택 칸: 보관하지 않은 학습 활동, 기본값은 마지막에 한 활동', () => {
  const activities = [
    { id: 'eng', name: '영어', color: '#22c55e', order: 1 },
    { id: 'math', name: '수학', color: 'red', order: 0 },
    { id: 'old', name: '보관', color: '#000000', archived: true, order: 2 },
  ];
  const choices = focusPopupChoices(activities);
  assert.deepEqual(choices, [{ id: 'math', name: '수학', color: '#6366f1' }, { id: 'eng', name: '영어', color: '#22c55e' }]);
  const blocks = [
    { activityId: 'math', date: '2026-12-10', startMin: 0, endMin: 600 },
    { activityId: 'eng', date: '2026-12-11', startMin: 60, endMin: 90 },
    { activityId: 'math', date: '2026-12-11', startMin: 0, endMin: 30 },
    { activityId: 'old', date: '2026-12-12', startMin: 0, endMin: 30 },
    { activityId: 'eng', kind: 'control', date: '2026-12-13', startMin: 0, endMin: 30 },
  ];
  assert.equal(lastStudyActivityId(blocks, choices), 'eng');
  assert.equal(lastStudyActivityId([], choices), null);
  assert.equal(focusPopupChoice(choices, null, 'eng'), 'eng');
  assert.equal(focusPopupChoice(choices, 'math', 'eng'), 'math', '팝업에서 고른 활동이 먼저');
  assert.equal(focusPopupChoice(choices, 'gone', null), 'math', '기록이 없으면 첫 활동');
  assert.equal(focusPopupChoice([], 'math', 'eng'), null);
});
