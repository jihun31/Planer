// 친구 그룹 깨우기 순수 로직 테스트 (src/features/groups/nudgeModel.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NUDGE_COOLDOWN_MS,
  formatNudgeWait,
  normalizeNudgeMessage,
  nudgeDoc,
  nudgeId,
  nudgeShowKey,
  nudgeText,
  nudgesToShow,
  sentNudgeStatus,
} from '../src/features/groups/nudgeModel.mjs';

const ts = (ms) => ({ toMillis: () => ms });

test('알림 문구는 한 줄: 기본 문구 또는 이름: 한마디', () => {
  assert.equal(nudgeText({ fromName: '지훈', message: '' }), '⏰ 지훈님이 깨웠어요');
  assert.equal(nudgeText({ fromName: '지훈', message: '   ' }), '⏰ 지훈님이 깨웠어요');
  assert.equal(nudgeText({ fromName: '지훈', message: ' 일어나\n공부하자! ' }), '⏰ 지훈: 일어나 공부하자!');
});

test('한마디는 공백을 정리하고 30자까지, 문서는 규칙이 받는 모양', () => {
  assert.equal(normalizeNudgeMessage('가'.repeat(40)).length, 30);
  const doc = nudgeDoc({ fromUid: 'a', toUid: 'b', fromName: ' 앨리스 ', message: '  hi  ', pet: { type: 'owl', stage: 9 }, sentDate: '2026-11-30', ts: 'TS' });
  assert.deepEqual(doc, {
    fromUid: 'a', toUid: 'b', fromName: '앨리스', message: 'hi', petType: 'owl', petStage: 5,
    sentDate: '2026-11-30', sentAt: 'TS', seenAt: null,
  });
  // 펫을 껐거나 모르는 펫이면 둘 다 null
  const off = nudgeDoc({ fromUid: 'a', toUid: 'b', fromName: 'x', pet: null, sentDate: '2026-11-30', ts: 'TS' });
  assert.equal(off.petType, null);
  assert.equal(off.petStage, null);
  assert.equal(nudgeDoc({ fromUid: 'a', toUid: 'b', fromName: 'x', pet: { type: 'unicorn', stage: 2 }, sentDate: 'd', ts: 1 }).petType, null);
  assert.equal(nudgeId('a', 'b'), 'a_b');
});

test('보낸 사람 상태: 오늘 보낸 것만 보이고, 같은 친구는 5분 대기', () => {
  const now = Date.parse('2026-11-30T05:00:00Z');
  assert.deepEqual(sentNudgeStatus(undefined, '2026-11-30', now), { shown: false, waitMs: 0, seen: false, sentMs: null });
  const sent = { sentDate: '2026-11-30', sentAt: ts(now - 60e3), seenAt: null };
  const st = sentNudgeStatus(sent, '2026-11-30', now);
  assert.equal(st.shown, true);
  assert.equal(st.seen, false);
  assert.equal(st.waitMs, NUDGE_COOLDOWN_MS - 60e3);
  assert.equal(formatNudgeWait(st.waitMs), '4:00');
  assert.equal(formatNudgeWait(1), '0:01');
  assert.equal(sentNudgeStatus({ ...sent, seenAt: ts(now) }, '2026-11-30', now).seen, true);
  assert.equal(sentNudgeStatus({ ...sent, sentAt: ts(now - NUDGE_COOLDOWN_MS - 1) }, '2026-11-30', now).waitMs, 0);
  // 어제 보낸 깨우기는 상태를 보이지 않는다
  assert.equal(sentNudgeStatus({ ...sent, sentDate: '2026-11-29' }, '2026-11-30', now).shown, false);
  // 숨은 개발자 모드: 대기 없이 바로 다시 보낼 수 있고, 보낸 상태는 그대로 보인다
  const dev = sentNudgeStatus(sent, '2026-11-30', now, { cooldown: false });
  assert.deepEqual(dev, { shown: true, waitMs: 0, seen: false, sentMs: now - 60e3 });
  assert.equal(sentNudgeStatus({ sentDate: '2026-11-30', sentAt: null, seenAt: null }, '2026-11-30', now, { cooldown: false }).waitMs, 0);
});

test('받는 쪽: 나에게 온 오늘의 미확인 깨우기만, 보낸 순서대로', () => {
  const list = [
    { id: 'c_me', fromUid: 'c', toUid: 'me', sentDate: '2026-11-30', sentAt: ts(30), seenAt: null },
    { id: 'b_me', fromUid: 'b', toUid: 'me', sentDate: '2026-11-30', sentAt: ts(10), seenAt: null },
    { id: 'd_me', fromUid: 'd', toUid: 'me', sentDate: '2026-11-29', sentAt: ts(5), seenAt: null },
    { id: 'e_me', fromUid: 'e', toUid: 'me', sentDate: '2026-11-30', sentAt: ts(5), seenAt: ts(6) },
    { id: 'me_b', fromUid: 'me', toUid: 'b', sentDate: '2026-11-30', sentAt: ts(5), seenAt: null },
  ];
  assert.deepEqual(nudgesToShow(list, 'me', '2026-11-30').map((n) => n.id), ['b_me', 'c_me']);
  // 같은 쌍을 다시 보내면 보인 적 없는 새 알림이다
  assert.notEqual(nudgeShowKey('g', list[0]), nudgeShowKey('g', { ...list[0], sentAt: ts(99) }));
});
